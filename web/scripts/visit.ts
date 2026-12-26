import "./load-env";
import { isMoveInProgress } from "../src/lib/db/move/lock";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { countsLine, firstRunProgress, stepProgress } from "../src/lib/queue/progress";
import { didNothing, runVisit, type VisitSummary } from "../src/lib/queue/visit";
import { runPendingMigrations } from "../src/lib/setup/runMigrations";
import { alreadyReported } from "../src/lib/system/after-visit";
import { isDataMovedAway, isGithubActions } from "../src/lib/system/cloudGate";
import { decideGithubVisit } from "../src/lib/system/github-visit";
import { acquirePipelineLock, releasePipelineLock } from "../src/lib/system/pipeline-lock";
import { withTelemetry, type TelemetryContext } from "../src/lib/telemetry";
import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";

/**
 * One visit to the job sites. The hourly task, "Find new jobs" and GitHub (as `npm run scrape`) run this.
 * - `--now` (or `--force`): the user asked for it, so do as much as a visit may, whatever the hour.
 * - `--first-run`: the short first search after setup. `--after-first-run`: the visit straight after it.
 * - `--in-pipeline`: the hourly task started it and holds the lock.
 */
const has = (...flags: string[]) => flags.some((flag) => process.argv.includes(flag));
const firstRun = has("--first-run");
/** Started by hand on GitHub's page, or by setup when it connects GitHub. */
const byHandOnGithub = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
const onSchedule = process.env.TRIGGER_TYPE === "schedule" || process.env.GITHUB_EVENT_NAME === "schedule";

async function visit(ctx: TelemetryContext): Promise<void> {
  const supabase = createSupabaseStaticClient();
  const summary = await runVisit(supabase, {
    hurry: has("--now", "--force") || byHandOnGithub,
    quick: firstRun,
    afterQuick: has("--after-first-run"),
    onProgress: (p) => ctx.setMetrics({ progress: firstRun ? firstRunProgress(p, false) : stepProgress(p) }),
  });
  await report(ctx, summary);
}

async function report(ctx: TelemetryContext, summary: VisitSummary): Promise<void> {
  const supabase = createSupabaseStaticClient();
  const { progress, ...details } = summary;
  const { found, checked, good, maybe, failed } = progress;
  console.log("[Visit] Done:", JSON.stringify(details, null, 2));
  ctx.setMetrics({
    visit: { found, checked, good, maybe, failed, problems: summary.problems, sorterProblem: summary.sorterProblem },
    progress: firstRun ? firstRunProgress(progress, true, summary.sorterProblem) : stepProgress(progress),
  });
  ctx.setSummary([countsLine(progress), ...summary.problems].join(" "));

  const { data: settings } = await supabase
    .from("app_settings")
    .select("id, schedule_timezone")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (settings) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("app_settings").update({ last_scraped_at: now }).eq("id", settings.id);
    if (error) console.warn("[Visit] Couldn't note when jobs were last looked for:", error.message);
  }

  // An hourly visit with nothing to do isn't worth a line in the history. One the user started is.
  const quiet = onSchedule && didNothing(summary);
  if (quiet && (await alreadyReported(supabase, summary.problems, settings?.schedule_timezone))) ctx.discard();
}

async function main() {
  if (!isSupabaseConfigured()) return console.log("[Visit] No database is set up yet.");
  if (isMoveInProgress()) return console.log("[Visit] Your data is being moved to another database. Skipping this visit.");
  const ownLock = !has("--in-pipeline");
  if (ownLock && !acquirePipelineLock()) return console.log("[Visit] Shortlisted is already looking for jobs. Skipping this visit.");
  try {
    const supabase = createSupabaseStaticClient();
    if (await isDataMovedAway(supabase)) return;
    const migrated = await runPendingMigrations(supabase, true);
    if (!migrated.ok) throw new Error(`The database isn't up to date${migrated.reason ? `: ${migrated.reason}` : "."}`);
    if (isGithubActions()) {
      // Asked before as well, but installing took a few minutes and another visit may have started.
      const { run, reason } = await decideGithubVisit(supabase, { byHand: byHandOnGithub });
      if (!run) return console.log(`[Visit] Skipping this visit: ${reason}`);
    } else if ((await isPausedForPlan(supabase)).paused) return;
    await withTelemetry(firstRun ? { workflowName: "First search", workflowId: "first_run" } : { workflowName: "Look for jobs", workflowId: "visit" }, visit);
  } finally {
    if (ownLock) releasePipelineLock();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[Visit] Failed:", err);
    process.exit(1);
  });
