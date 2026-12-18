import "./load-env";
import fs from "fs";
import path from "path";

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import { formatResumeToText, evaluateJobFit } from "../src/lib/llm";
import { getCompanyIntelligence } from "../src/lib/company-intel";
import { remainingToday, resolveDailyLimits, startOfTodayIso } from "../src/lib/daily-limits";
import { Resume } from "../src/types";
import { withTelemetry, TelemetryContext } from "../src/lib/telemetry";

/** Failed scoring attempts after which a job leaves the automatic queue (manual rescore still works). */
const MAX_SCORE_ATTEMPTS = 5;
/** Consecutive failures that abort a run (provider outage / bad key), so attempts are not burned queue-wide. */
const MAX_CONSECUTIVE_FAILURES = 3;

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
  const { data: dbSettings } = await supabase
    .from("app_settings")
    .select("llm_api_key, llm_model, llm_provider, llm_base_url, llm_tier, jobs_to_score_per_run, max_jobs_per_search, schedule_timezone, llm_request_delay_seconds, dream_job_profile, job_search_mode")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { validateLLMSettings } = await import("../src/lib/llm/gateway");
  const validatedLLM = validateLLMSettings({
    provider: dbSettings?.llm_provider,
    model: dbSettings?.llm_model,
    apiKey: dbSettings?.llm_api_key,
    baseUrl: dbSettings?.llm_base_url,
  });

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
      ctx?.setMetrics({ jobs_evaluated: 0, successful_scores: 0, failed_scores: 0, model: validatedLLM.model, daily_limit_reached: true });
      ctx?.setSummary(msg);
      return;
    }
  }
  const delayMs = (dbSettings?.llm_request_delay_seconds ?? 8) * 1000;
  const activeModel = validatedLLM.model;
  const searchMode = (dbSettings?.job_search_mode as "get_hired_fast" | "dream_hunter") || "get_hired_fast";

  console.log(
    `✓ Using AI Engine: ${validatedLLM.provider} / "${activeModel}" from Supabase app_settings ` +
    `(Batch limit: ${batchLimit} jobs, Delay: ${delayMs / 1000}s, Strategy: ${searchMode === "dream_hunter" ? "Dream Hunter" : "Get Hired Fast"}).`
  );

  // 2. Fetch base resume
  let baseResume: Resume | null = null;
  const { data: dbResume } = await supabase
    .from("base_resume")
    .select("resume_data")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (dbResume?.resume_data) {
    baseResume = dbResume.resume_data as Resume;
    console.log("✓ Loaded base resume from Supabase database.");
  } else {
    const localCandidates = [
      path.resolve(process.cwd(), "resume.json"),
      path.resolve(process.cwd(), "..", "resume.json"),
    ];

    for (const cand of localCandidates) {
      if (fs.existsSync(cand)) {
        baseResume = JSON.parse(fs.readFileSync(cand, "utf-8"));
        console.log(`✓ Loaded base resume from local file: ${cand}`);
        break;
      }
    }
  }

  if (!baseResume) {
    const errorMsg = "No base resume found in Supabase or locally. Please parse a resume first.";
    console.error(`ERROR: ${errorMsg}`);
    throw new Error(errorMsg);
  }

  const baseResumeText = formatResumeToText(baseResume);

  // 3. Fetch jobs to score
  const buildQuery = (withAttemptTracking: boolean) => {
    let query = supabase
      .from("jobs")
      .select("job_id, job_title, company, description, level, location, application_url, salary_min, salary_max, salary_currency, salary_period, is_interested")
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

  const recordScoreFailure = async (jobId: string, message: string) => {
    if (cli.dryRun || !attemptTracking) return;
    const { data: row } = await supabase.from("jobs").select("score_attempts").eq("job_id", jobId).maybeSingle();
    await supabase
      .from("jobs")
      .update({
        score_attempts: (Number(row?.score_attempts) || 0) + 1,
        last_score_error: message.slice(0, 500),
      })
      .eq("job_id", jobId);
  };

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
  const companyIntelMemo = new Map<string, any>();

  for (let i = 0; i < jobsToScore.length; i++) {
    const job = jobsToScore[i];
    console.log(`[${i + 1}/${jobsToScore.length}] Scoring: "${job.job_title}" at "${job.company}" (${job.job_id})`);

    try {
      let companyIntel = null;
      if (searchMode === "dream_hunter" && job.company) {
        const memoKey = job.company.trim().toLowerCase();
        if (companyIntelMemo.has(memoKey)) {
          companyIntel = companyIntelMemo.get(memoKey);
        } else {
          try {
            companyIntel = await getCompanyIntelligence(
              job.company,
              job.location || "Singapore",
              supabase,
              Boolean(cli.force || cli.rescore),
              {
                applicationUrl: job.application_url,
                jobTitle: job.job_title,
              }
            );
            companyIntelMemo.set(memoKey, companyIntel);
          } catch (intelErr: any) {
            console.warn(`  ⚠ Could not fetch company intel for ${job.company}:`, intelErr.message);
          }
        }
      }

      const evalResult = await evaluateJobFit(
        baseResumeText,
        {
          job_id: job.job_id,
          job_title: job.job_title,
          company: job.company,
          level: job.level,
          description: job.description,
          salary_min: job.salary_min,
          salary_max: job.salary_max,
          salary_currency: job.salary_currency,
          salary_period: job.salary_period,
        },
        dbSettings?.dream_job_profile,
        searchMode,
        companyIntel
      );

      if (evalResult !== null) {
        if (!cli.dryRun) {
          const { error: updateError } = await supabase
            .from("jobs")
            .update({
              resume_score: evalResult.resume_score,
              dream_score: evalResult.dream_score,
              total_score: evalResult.total_score,
              score_breakdown: evalResult.score_breakdown,
              resume_score_stage: "initial",
              ...(hasScoredAtColumn ? { scored_at: new Date().toISOString() } : {}),
              ...(attemptTracking ? { score_attempts: 0, last_score_error: null } : {}),
            })
            .eq("job_id", job.job_id);

          if (updateError) {
            console.error(`Failed to update score in Supabase for ${job.job_id}:`, updateError.message);
            failedScores++;
            consecutiveFailures++;
          } else {
            consecutiveFailures = 0;
            const scoreLabel = evalResult.dream_score !== null
              ? `ATS: ${evalResult.resume_score} | Dream: ${evalResult.dream_score}`
              : `ATS: ${evalResult.resume_score} | Fast Hire`;
            console.log(`  ✓ Overall: ${evalResult.total_score}/100 (${scoreLabel}) saved.`);
            successfulScores++;
          }
        } else {
          const scoreLabel = evalResult.dream_score !== null
            ? `ATS: ${evalResult.resume_score} | Dream: ${evalResult.dream_score}`
            : `ATS: ${evalResult.resume_score} | Fast Hire`;
          console.log(`  [Dry-Run] Evaluated: Overall: ${evalResult.total_score}/100 (${scoreLabel}).`);
          successfulScores++;
        }
      } else {
        console.warn(`  ⚠ Could not determine score for job ${job.job_id}`);
        failedScores++;
        consecutiveFailures++;
        await recordScoreFailure(job.job_id, "AI evaluation returned no usable result");
      }
    } catch (err: any) {
      console.error(`  ✗ Error scoring job ${job.job_id}:`, err.message);
      failedScores++;
      consecutiveFailures++;
      await recordScoreFailure(job.job_id, err?.message || String(err));
    }

    // Circuit breaker: several failures in a row usually means a provider outage or bad
    // credentials, not bad jobs. Stop instead of burning attempts across the whole queue.
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      console.error(
        `  ✗ ${consecutiveFailures} consecutive scoring failures; stopping this run. Check AI provider status / API key.`
      );
      abortedEarly = true;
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
