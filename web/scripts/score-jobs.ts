import "./load-env";
import { isDataMovedAway } from "../src/lib/system/cloudGate";

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import { remainingToday, resolveDailyLimits, startOfTodayIso } from "../src/lib/daily-limits";
import { withTelemetry, TelemetryContext } from "../src/lib/telemetry";
import { createStepReporter } from "../src/lib/activity/stepProgress";
import {
  MAX_CONSECUTIVE_FAILURES,
  MAX_SCORE_ATTEMPTS,
  SCORE_JOB_COLUMNS,
  ScoringContext,
  loadBaseResumeText,
  loadScoringSettings,
  scoreAndSaveJob,
} from "../src/lib/scoring/score-one";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ScoreCliArgs {
  limit?: number;
  jobId?: string;
  force?: boolean;
  dryRun?: boolean;
  rescore?: boolean;
}

function parseScoreCliArgs(): ScoreCliArgs {
  const args = process.argv.slice(2);
  const result: ScoreCliArgs = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") {
      result.dryRun = true;
    } else if (arg === "--force" || arg === "-f") {
      result.force = true;
    } else if (arg === "--rescore") {
      result.rescore = true;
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

async function runJobScorer(ctx?: TelemetryContext) {
  console.log("=== Starting Scheduled Job Scorer (TypeScript) ===");
  const cli = parseScoreCliArgs();
  console.log(`[CLI] Options: limit=${cli.limit ?? "default"}, force=${Boolean(cli.force)}, dryRun=${Boolean(cli.dryRun)}, jobId=${cli.jobId ?? "none"}`);

  const supabase = createSupabaseStaticClient();

  // 1. Load dynamic AI configuration from Supabase app_settings (Single Source of Truth)
  const scoringSettings = await loadScoringSettings(supabase);
  const { dbSettings } = scoringSettings;

  // Daily limit: counts jobs scored since local midnight (schedule time zone), wherever this runs.
  const dailyJobLimit = resolveDailyLimits(dbSettings).jobs;
  let hasScoredAtColumn = true;
  let batchLimit: number;
  if (cli.limit) {
    batchLimit = cli.limit;
  } else if (cli.force || cli.jobId) {
    batchLimit = cli.force ? Math.max(dailyJobLimit, 50) : dailyJobLimit;
  } else {
    const since = startOfTodayIso(dbSettings?.schedule_timezone);
    const { count: scoredToday, error: countError } = await supabase
      .from("jobs")
      .select("job_id", { count: "exact", head: true })
      .gte("scored_at", since);
    if (countError) {
      hasScoredAtColumn = !/scored_at/i.test(countError.message || "");
      console.warn(`  ⚠ Could not count today's scored jobs (${countError.message}); using the full daily limit.`);
    }
    batchLimit = remainingToday(dailyJobLimit, countError ? 0 : scoredToday ?? 0);
    console.log(`Daily limit: ${dailyJobLimit} jobs; scored today: ${countError ? "unknown" : scoredToday ?? 0}; this run: up to ${batchLimit}.`);
    if (batchLimit === 0) {
      const msg = `Daily scoring limit of ${dailyJobLimit} jobs reached. The rest will be scored tomorrow.`;
      console.log(msg);
      ctx?.setMetrics({ jobs_evaluated: 0, successful_scores: 0, failed_scores: 0, model: scoringSettings.model, daily_limit_reached: true });
      ctx?.setSummary(msg);
      return;
    }
  }
  const { delayMs, searchMode, model: activeModel } = scoringSettings;

  console.log(
    `✓ Using AI Engine: ${scoringSettings.provider} / "${activeModel}" from Supabase app_settings ` +
    `(Batch limit: ${batchLimit} jobs, Delay: ${delayMs / 1000}s, Strategy: ${searchMode === "dream_hunter" ? "Dream Hunter" : "Get Hired Fast"}).`
  );

  // 2. Fetch base resume
  const baseResumeText = await loadBaseResumeText(supabase);

  // 3. Fetch jobs to score
  const buildQuery = (withAttemptTracking: boolean) => {
    let query = supabase
      .from("jobs")
      .select(SCORE_JOB_COLUMNS)
      .eq("is_active", true);

    if (cli.jobId) {
      query = query.eq("job_id", cli.jobId);
    } else {
      // Exclude jobs marked as Not Interested (is_interested = false) from batch scoring
      query = query.or("is_interested.is.null,is_interested.eq.true");

      if (!cli.rescore) {
        // ALWAYS score only pending unscored jobs unless explicit --rescore flag is passed
        query = query.is("resume_score", null);
        // Jobs that keep failing (bad JSON, oversized JD, 400s) are retired after MAX_SCORE_ATTEMPTS
        if (withAttemptTracking) query = query.lt("score_attempts", MAX_SCORE_ATTEMPTS);
      }

      // Prioritize explicitly Interested jobs, then jobs with fewer failed attempts (so failing
      // jobs sink below fresh ones instead of being retried first forever), then newest first
      query = query.order("is_interested", { ascending: false, nullsFirst: false });
      if (withAttemptTracking) query = query.order("score_attempts", { ascending: true });
    }

    return query.order("scraped_at", { ascending: false }).limit(batchLimit);
  };

  let attemptTracking = true;
  let { data: jobsToScore, error: fetchError } = await buildQuery(true);
  if (fetchError && /score_attempts/i.test(fetchError.message || "")) {
    // Database not migrated yet (20261212_02_job_score_attempts): fall back to the legacy queue.
    console.warn("  ⚠ jobs.score_attempts column missing; run `npm run migrate`. Using legacy scoring queue.");
    attemptTracking = false;
    ({ data: jobsToScore, error: fetchError } = await buildQuery(false));
  }

  if (fetchError) {
    console.error("Error fetching jobs to score:", fetchError);
    throw fetchError;
  }

  if (!jobsToScore || jobsToScore.length === 0) {
    console.log("No jobs require scoring at this time.");
    ctx?.setMetrics({ jobs_evaluated: 0, successful_scores: 0, failed_scores: 0, model: activeModel });
    ctx?.setSummary("No jobs require scoring at this time.");
    return;
  }

  console.log(`Found ${jobsToScore.length} job(s) to process.`);
  let successfulScores = 0;
  let failedScores = 0;
  let consecutiveFailures = 0;
  let abortedEarly = false;
  const scoringCtx: ScoringContext = {
    ...scoringSettings,
    supabase,
    baseResumeText,
    hasScoredAtColumn,
    attemptTracking,
    dryRun: cli.dryRun,
    refreshCompanyIntel: Boolean(cli.force || cli.rescore),
    companyIntelMemo: new Map<string, any>(),
  };

  // Live progress for the Live activity panel
  const reporter = createStepReporter({
    total: jobsToScore.length,
    waitMs: delayMs,
    assumedItemMs: 10_000,
    publish: (progress) => ctx?.setMetrics({ progress }),
  });

  for (let i = 0; i < jobsToScore.length; i++) {
    const job = jobsToScore[i];
    console.log(`[${i + 1}/${jobsToScore.length}] Scoring: "${job.job_title}" at "${job.company}" (${job.job_id})`);

    reporter.start({ id: job.job_id, title: job.job_title, company: job.company });
    const result = await scoreAndSaveJob(scoringCtx, job);
    if (result.ok) {
      successfulScores++;
      consecutiveFailures = 0;
      reporter.finish("done", { score: result.totalScore ?? null });
    } else {
      failedScores++;
      consecutiveFailures++;
      reporter.finish("failed", { note: "Couldn't score" });
    }

    // Circuit breaker: several failures in a row usually means a provider outage or bad
    // credentials, not bad jobs. Stop instead of burning attempts across the whole queue.
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      console.error(
        `  ✗ ${consecutiveFailures} consecutive scoring failures; stopping this run. Check AI provider status / API key.`
      );
      abortedEarly = true;
      reporter.stop();
      break;
    }

    if (i < jobsToScore.length - 1) {
      await sleep(delayMs);
    }
  }

  console.log("=== Job Scoring Finished ===");
  console.log(`Successfully scored: ${successfulScores}`);
  console.log(`Failed / Skipped: ${failedScores}`);

  if (ctx) {
    ctx.setMetrics({
      jobs_evaluated: jobsToScore.length,
      successful_scores: successfulScores,
      failed_scores: failedScores,
      model: activeModel,
      dry_run: Boolean(cli.dryRun),
    });
    ctx.setSummary(
      cli.dryRun
        ? `[Dry-Run] Evaluated ${jobsToScore.length} jobs with ${activeModel}.`
        : `Evaluated ${jobsToScore.length} jobs with ${activeModel}: ${successfulScores} scored successfully, ${failedScores} failed/skipped.${abortedEarly ? " Stopped early after repeated failures." : ""}`
    );
  }
}

async function main() {
  // Cloud runs stop once the data moved to the user's computer (no run row is written).
  if (await isDataMovedAway(createSupabaseStaticClient())) return;
  await withTelemetry(
    {
      workflowName: "AI Job Scorer",
      workflowId: "score_jobs",
    },
    async (ctx) => {
      await runJobScorer(ctx);
    }
  );
}

main().catch((err) => {
  console.error("Fatal error during scoring:", err);
  process.exit(1);
});
