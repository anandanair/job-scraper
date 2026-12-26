import "./load-env";
import { isDataMovedAway } from "../src/lib/system/cloudGate";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import { withTelemetry, TelemetryContext } from "../src/lib/telemetry";
import { createStepReporter } from "../src/lib/activity/stepProgress";
import { loadScoringSettings } from "../src/lib/scoring/score-one";
import { listWaitingForResume, resumesLeftToday, tailorJob } from "../src/lib/tailoring/tailor-job";

/** Tailors resumes for jobs the user marked as interested, within the daily limit. */

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface CustomizeCliArgs {
  limit?: number;
  jobId?: string;
  force?: boolean;
  dryRun?: boolean;
}

function parseCustomizeCliArgs(): CustomizeCliArgs {
  const args = process.argv.slice(2);
  const result: CustomizeCliArgs = {};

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
    } else if (arg.startsWith("--job-id=")) {
      result.jobId = arg.slice("--job-id=".length);
    } else if (arg === "--job-id" && args[i + 1]) {
      result.jobId = args[++i];
    }
  }
  return result;
}

async function runResumeCustomizer(ctx?: TelemetryContext) {
  const cli = parseCustomizeCliArgs();
  const supabase = createSupabaseStaticClient();
  const { model, delayMs } = await loadScoringSettings(supabase);

  const { left, perDay } = await resumesLeftToday(supabase);
  const limit = cli.limit ?? left;
  if (limit === 0 && !cli.jobId) {
    const msg = `Daily tailoring limit of ${perDay} resumes reached. More will be tailored tomorrow.`;
    console.log(msg);
    ctx?.setSummary(msg);
    return;
  }

  const jobs = cli.jobId ? [{ job_id: cli.jobId, job_title: cli.jobId, company: "" }] : await listWaitingForResume(supabase, limit);
  if (jobs.length === 0) {
    const msg = "No job you marked as interested needs a resume.";
    console.log(msg);
    ctx?.setMetrics({ candidates_found: 0, resumes_tailored: 0, failed_count: 0, model });
    ctx?.setSummary(msg);
    return;
  }
  console.log(`${jobs.length} job(s) you marked as interested need a resume (AI: ${model}).`);
  if (cli.dryRun) {
    for (const job of jobs) console.log(`  [Dry-Run] ${job.job_title} · ${job.company}`);
    return;
  }

  let tailored = 0;
  let failed = 0;
  const reporter = createStepReporter({
    total: jobs.length,
    waitMs: delayMs,
    assumedItemMs: 45_000,
    publish: (progress) => ctx?.setMetrics({ progress }),
  });
  for (const [i, job] of jobs.entries()) {
    if (i > 0) await sleep(delayMs);
    console.log(`[${i + 1}/${jobs.length}] "${job.job_title}" at "${job.company}"`);
    reporter.start({ id: job.job_id, title: job.job_title, company: job.company });
    try {
      const result = await tailorJob(supabase, job.job_id, { onlyIfWaiting: !cli.jobId, regenerate: cli.force });
      if (result) tailored++;
      reporter.finish(result ? "done" : "skipped", result ? { score: result.job.resume_score ?? null, note: "Resume ready" } : { note: "Not needed any more" });
    } catch (err) {
      failed++;
      console.error(`  ✗ ${(err as Error).message}`);
      reporter.finish("failed", { note: "Couldn't tailor" });
    }
  }
  console.log(`Tailored: ${tailored} | Failed: ${failed}`);
  ctx?.setMetrics({ candidates_found: jobs.length, resumes_tailored: tailored, failed_count: failed, model });
  ctx?.setSummary(`Tailored ${tailored} of ${jobs.length} resume(s) (AI: ${model}).`);
}

async function main() {
  // Cloud runs stop once the data moved to the user's computer (no run row is written).
  if (await isDataMovedAway(createSupabaseStaticClient())) return;
  if ((await isPausedForPlan(createSupabaseStaticClient())).paused) return;
  await withTelemetry(
    {
      workflowName: "ATS Resume Tailor",
      workflowId: "customize_resumes",
    },
    async (ctx) => {
      await runResumeCustomizer(ctx);
    }
  );
}

main().catch((err) => {
  console.error("Fatal error during resume customization:", err);
  process.exit(1);
});
