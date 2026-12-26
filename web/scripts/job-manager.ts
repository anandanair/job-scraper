import "./load-env";
import { isDataMovedAway } from "../src/lib/system/cloudGate";

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import { withTelemetry, TelemetryContext } from "../src/lib/telemetry";
import { rollUpOldSightings } from "../src/lib/sightings/retention";
import { createStepReporter } from "../src/lib/activity/stepProgress";
import { IMPIT_FIX_HINT, ImpersonationUnavailableError } from "../src/lib/impit-client";
import { LinkedInRunGuard, guardedLinkedInFetch } from "../src/lib/scraper/linkedin-transport";
import { getCooldown } from "../src/lib/scraper/cooldowns";
import { linkedInPushedBackOn, localDay } from "../src/lib/queue/linkedin-limit";

const INACTIVE_KEYWORDS = [
  "this job is no longer available",
  "job is closed",
  "no longer accepting applications",
  "position has been filled",
  "posting has closed",
];

/**
 * LinkedIn checks for one run: stop at the first rate limit / block instead of firing every
 * remaining check into it. The unchecked jobs are simply checked next run. This never writes the
 * shared LinkedIn pause, so a throttled check can't pause job search; it only respects it.
 */
interface LinkedInCheckState {
  guard: LinkedInRunGuard;
  /** Why LinkedIn checks are off for this run (pause from an earlier run, missing impit). */
  disabledReason: string | null;
}

/** true = open, false = closed, null = couldn't tell (try again later), "unchecked" = no way to check this provider. */
type LivenessResult = boolean | null | "unchecked";

function isLinkedInJob(jobId: string, provider?: string | null): boolean {
  return (!provider || provider === "linkedin") && /^\d+$/.test(jobId.trim());
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ManagerCliArgs {
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
}

function parseManagerCliArgs(): ManagerCliArgs {
  const args = process.argv.slice(2);
  const result: ManagerCliArgs = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") {
      result.dryRun = true;
    } else if (arg === "--force" || arg === "-f") {
      result.force = true;
    } else if (arg.startsWith("--limit=")) {
      const lim = parseInt(arg.split("=")[1], 10);
      if (!isNaN(lim) && lim > 0) result.limit = lim;
    } else if (arg === "--limit" && args[i + 1]) {
      const lim = parseInt(args[++i], 10);
      if (!isNaN(lim) && lim > 0) result.limit = lim;
    }
  }
  return result;
}

async function checkJobActive(
  jobId: string,
  provider: string | null | undefined,
  linkedin: LinkedInCheckState
): Promise<LivenessResult> {
  // 1. CareersFuture Liveness Check
  if (provider === "careers_future") {
    const cfUrl = `https://api.mycareersfuture.gov.sg/v2/jobs/${jobId.trim()}`;
    try {
      const res = await fetch(cfUrl, {
        method: "GET",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12000),
      });

      if (res.status === 404) {
        return false; // Confirmed closed/removed
      }

      if (res.status >= 400) {
        return null; // Server or rate error, inconclusive
      }

      const data = await res.json().catch(() => null);
      if (!data) return null;

      if (data.status === "closed" || data.isClosed === true) {
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn(`  [CareersFuture] Network check error for ${jobId}:`, err.message);
      return null;
    }
  }

  // 2. Direct ATS Boards (Greenhouse, Lever, Ashby)
  if (provider === "greenhouse" || provider === "lever" || provider === "ashby") {
    // Direct ATS jobs are actively verified during ATS fetch cycles
    return true;
  }

  // 3. LinkedIn Guest Liveness Check (only real LinkedIn job IDs: RemoteOK or imported jobs
  //    have other IDs and would come back "not found")
  if (!isLinkedInJob(jobId, provider)) {
    return "unchecked";
  }
  if (linkedin.disabledReason || linkedin.guard.stopped) {
    return null;
  }

  const url = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId.trim()}`;
  try {
    const { result, action } = await guardedLinkedInFetch(url, "liveness", linkedin.guard, { timeoutMs: 20_000 });
    if (!result || action !== "continue") {
      return null; // Blocked, sign-in wall or odd page: never mark a job closed on that
    }
    if (result.state === "not_found") {
      return false;
    }
    const html = result.html.toLowerCase();
    if (INACTIVE_KEYWORDS.some((keyword) => html.includes(keyword))) {
      return false;
    }
    return true;
  } catch (err: any) {
    if (err instanceof ImpersonationUnavailableError) {
      linkedin.disabledReason = "browser impersonation (impit) could not load";
      console.warn(`  [LinkedIn] Skipping LinkedIn checks this run: ${linkedin.disabledReason}. ${IMPIT_FIX_HINT}`);
      return null;
    }
    console.log(`  [LinkedIn] Network check error for ${jobId}: ${err?.message || err}`);
    return null;
  }
}

async function runJobManager(ctx?: TelemetryContext) {
  console.log("=== Starting Job Liveness Manager (TypeScript) ===");
  const cli = parseManagerCliArgs();
  console.log(`[CLI] Options: limit=${cli.limit ?? "default (20)"}, force=${Boolean(cli.force)}, dryRun=${Boolean(cli.dryRun)}`);

  const supabase = createSupabaseStaticClient();

  // Housekeeping: fold skipped sightings older than 90 days into the daily search totals.
  if (!cli.dryRun) {
    const rolledUp = await rollUpOldSightings(supabase);
    if (rolledUp) console.log(`[Sightings] Rolled up ${rolledUp} skipped jobs older than 90 days.`);
    if (rolledUp !== null) ctx?.setMetrics({ sightings_rolled_up: rolledUp });
  }

  // Find active jobs that haven't been checked recently (older than 3 days, or null last_checked)
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const limitCount = cli.limit || 20;

  let query = supabase
    .from("jobs")
    .select("job_id, job_title, company, last_checked, provider")
    .eq("is_active", true);

  if (!cli.force) {
    query = query.or(`last_checked.is.null,last_checked.lt.${threeDaysAgo}`);
  }

  query = query.order("last_checked", { ascending: true, nullsFirst: true }).limit(limitCount);

  const { data: jobsToCheck, error } = await query;

  if (error) {
    console.error("Error fetching jobs to check:", error.message);
    throw error;
  }

  if (!jobsToCheck || jobsToCheck.length === 0) {
    console.log("No jobs require expiry checks at this time.");
    ctx?.setMetrics({ jobs_checked: 0, jobs_active: 0, jobs_closed: 0, inconclusive: 0 });
    ctx?.setSummary("No active jobs overdue for availability check.");
    return;
  }

  console.log(`Checking status of ${jobsToCheck.length} active jobs...`);

  // No waiting on rate limits here: unchecked jobs just wait for the next run.
  const linkedin: LinkedInCheckState = { guard: new LinkedInRunGuard({ waitBudgetMs: 0 }), disabledReason: null };
  const paused = await getCooldown(supabase, "linkedin");
  if (paused) {
    linkedin.disabledReason = `paused until ${paused.until.toISOString()} after an earlier ${paused.state}`;
    console.log(`[LinkedIn] Skipping LinkedIn checks this run: ${linkedin.disabledReason}.`);
  } else {
    const { data: settings } = await supabase.from("app_settings").select("schedule_timezone").order("updated_at", { ascending: false }).limit(1).maybeSingle();
    // Looking for new jobs comes first on a day LinkedIn is already strict.
    if (await linkedInPushedBackOn(supabase, localDay(settings?.schedule_timezone)).catch(() => false)) {
      linkedin.disabledReason = "it slowed us down today";
      console.log("[LinkedIn] Skipping LinkedIn checks this run: it slowed us down today.");
    }
  }
  let activeCount = 0;
  let closedCount = 0;
  let skippedCount = 0;
  // Live progress for the Live activity panel
  const reporter = createStepReporter({
    total: jobsToCheck.length,
    waitMs: 6_000,
    assumedItemMs: 3_000,
    publish: (progress) => ctx?.setMetrics({ progress }),
  });

  for (let i = 0; i < jobsToCheck.length; i++) {
    const job = jobsToCheck[i];
    reporter.start({ id: job.job_id, title: job.job_title, company: job.company });
    console.log(`[${i + 1}/${jobsToCheck.length}] Checking job ${job.job_id} ("${job.job_title}" at "${job.company}", Provider: ${job.provider || "linkedin"})...`);

    const linkedinOff = Boolean(linkedin.disabledReason || linkedin.guard.stopped);
    const isActive = await checkJobActive(job.job_id, job.provider, linkedin);
    // Nothing was sent if LinkedIn was already off for this job, so no need to wait after it.
    const sentRequest = !(linkedinOff && isLinkedInJob(job.job_id, job.provider)) && isActive !== "unchecked";

    if (isActive === false) {
      console.log(`  ✗ Job ${job.job_id} is CLOSED / INACTIVE. Marking is_active=false.`);
      if (!cli.dryRun) {
        await supabase
          .from("jobs")
          .update({
            is_active: false,
            job_state: "closed",
            last_checked: new Date().toISOString(),
          })
          .eq("job_id", job.job_id);
      } else {
        console.log(`  [Dry-Run] Would mark job ${job.job_id} as closed.`);
      }
      closedCount++;
      reporter.finish("done", { note: "Closed" });
    } else if (isActive === true || isActive === "unchecked") {
      if (isActive === true) console.log(`  ✓ Job ${job.job_id} is still ACTIVE.`);
      if (!cli.dryRun) {
        await supabase
          .from("jobs")
          .update({
            last_checked: new Date().toISOString(),
          })
          .eq("job_id", job.job_id);
      } else {
        console.log(`  [Dry-Run] Would update last_checked for job ${job.job_id}.`);
      }
      if (isActive === true) {
        activeCount++;
        reporter.finish("done", { note: "Still open" });
      } else {
        console.log(`  (No way to check ${job.provider} jobs yet; marked as checked.)`);
        reporter.finish("skipped", { note: "Can't check this site" });
      }
    } else {
      console.log(`  ⚠ Check for job ${job.job_id} inconclusive, skipping.`);
      skippedCount++;
      reporter.finish("skipped", { note: "Couldn't check" });
    }

    if (i < jobsToCheck.length - 1 && sentRequest) {
      const delay = Math.floor(Math.random() * 4000) + 4000; // 4 to 8s randomized delay
      await sleep(delay);
    }
  }

  if (linkedin.guard.stopped) {
    console.log(
      `[LinkedIn] LinkedIn pushed back (${linkedin.guard.stopped.state}); the remaining LinkedIn jobs will be checked next run.`
    );
  }

  console.log("=== Job Liveness Check Finished ===");
  console.log(`Active: ${activeCount} | Closed: ${closedCount} | Inconclusive: ${skippedCount}`);

  if (ctx) {
    ctx.setMetrics({
      jobs_checked: jobsToCheck.length,
      jobs_active: activeCount,
      jobs_closed: closedCount,
      inconclusive: skippedCount,
      dry_run: Boolean(cli.dryRun),
    });
    ctx.setSummary(
      cli.dryRun
        ? `[Dry-Run] Checked ${jobsToCheck.length} jobs: ${activeCount} active, ${closedCount} expired/closed, ${skippedCount} inconclusive.`
        : `Checked ${jobsToCheck.length} jobs: ${activeCount} active, ${closedCount} expired/closed, ${skippedCount} inconclusive.`
    );
  }
}

async function main() {
  // Cloud runs stop once the data moved to the user's computer (no run row is written).
  if (await isDataMovedAway(createSupabaseStaticClient())) return;
  await withTelemetry(
    {
      workflowName: "Job Expiration Manager",
      workflowId: "job_manager",
    },
    async (ctx) => {
      await runJobManager(ctx);
    }
  );
}

main().catch((err) => {
  console.error("Fatal error in job manager:", err);
  process.exit(1);
});
