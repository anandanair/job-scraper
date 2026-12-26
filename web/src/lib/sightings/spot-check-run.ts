import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedInConfig, ScrapedJob } from "@/lib/scraper/types";
import { fetchLinkedInJobDetails } from "@/lib/scraper/linkedin";
import { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import { fetchCareersFutureJobDetails } from "@/lib/scraper/careers-future";
import { saveJobsToSupabase } from "@/lib/scraper/supabase-utils";
import { fetchJobFromUrl } from "@/lib/jobs/fetch-from-url";
import { remainingToday, resolveDailyLimits, spotCheckLimit } from "@/lib/daily-limits";
import {
  buildScoreUpdate,
  evaluateScoreableJob,
  loadBaseResume,
  loadScoringSettings,
  probeScoringColumns,
  type ScoringSettings,
} from "@/lib/scoring/score-one";
import { GOOD_MATCH } from "@/lib/scoring";
import { scoredToday, spotChecksToday } from "@/lib/scoring/daily-usage";
import type { SightingRecorder, SightingEntry } from "./recorder";
import {
  emptySpotCheck,
  pickSpotCheck,
  runSpotCheck,
  SPOT_CHECK_SIZE,
  SPOT_CHECK_SKIP_LABELS,
  type SpotCheckDeps,
  type SpotCheckResult,
} from "./spot-check";

/** A spot check that didn't run, with the reason in the log. */
function skippedCheck(reason: string, detail?: string): SpotCheckResult {
  console.log(`[Spot check] Skipped: ${SPOT_CHECK_SKIP_LABELS[reason] ?? reason}${detail ? ` (${detail})` : ""}.`);
  return emptySpotCheck(reason);
}

export type CheckedBy = "spot_check" | "manual_check";

/** Reads a skipped listing's full posting from its source. */
function postingReader(linkedinConfig?: LinkedInConfig) {
  // One guard for all reads: a LinkedIn push-back stops its remaining picks (no waiting).
  const guard = new LinkedInRunGuard({ waitBudgetMs: 0 });
  return async (entry: SightingEntry): Promise<ScrapedJob | null> => {
    if (entry.source === "linkedin") return fetchLinkedInJobDetails(entry.listingId, undefined, linkedinConfig, guard);
    if (entry.source === "careers_future") return fetchCareersFutureJobDetails(entry.listingId);
    if (!entry.url) return null;
    const p = await fetchJobFromUrl(entry.url, { title: entry.title, company: entry.company, location: entry.location });
    if (!p.description) return null;
    return {
      job_id: entry.listingId,
      job_title: p.title,
      company: p.company,
      level: null,
      location: p.location,
      description: p.description,
      provider: entry.source,
      workplace_type: (p.workplaceType as ScrapedJob["workplace_type"]) ?? null,
      application_url: entry.url,
    };
  };
}

/**
 * Everything a check needs: read the posting, score it without saving, store the score on the
 * listing's sightings, and save a good match with rescued_by = `checkedBy`. Throws when there's no
 * usable AI setup or resume.
 */
export async function prepareChecks(
  supabase: SupabaseClient,
  checkedBy: CheckedBy,
  opts: { linkedinConfig?: LinkedInConfig; scoring?: ScoringSettings; quick?: boolean } = {}
): Promise<SpotCheckDeps> {
  const scoring = opts.scoring ?? (await loadScoringSettings(supabase));
  const resume = await loadBaseResume(supabase);
  const columns = await probeScoringColumns(supabase);
  const evalCtx = { ...scoring, resume };

  return {
    // A single check the user is waiting on skips the long pause between LinkedIn pages.
    readPosting: postingReader(
      opts.quick ? { ...(opts.linkedinConfig ?? ({} as LinkedInConfig)), detailFetchMinDelay: 1, detailFetchMaxDelay: 3 } : opts.linkedinConfig
    ),
    evaluate: async (job) => {
      const result = await evaluateScoreableJob(evalCtx, job);
      // Reports count a check as good from GOOD_MATCH on, so anything less stays below it.
      return result.verdict === "good" ? result : { ...result, total_score: Math.min(result.total_score, GOOD_MATCH - 1) };
    },
    recordCheck: async (entry, score) => {
      await supabase
        .from("job_sightings")
        .update({ check_score: Math.round(score), checked_at: new Date().toISOString(), checked_by: checkedBy })
        .eq("listing_id", entry.listingId)
        .eq("source", entry.source);
    },
    saveRescue: async (entry, posting, evaluation) => {
      const saved = await saveJobsToSupabase(supabase, [{ ...posting, job_id: entry.listingId, provider: entry.source }]);
      if (saved === 0) return false;
      const { error } = await supabase
        .from("jobs")
        .update({ ...buildScoreUpdate(evaluation, columns), rescued_by: checkedBy })
        .eq("job_id", entry.listingId);
      if (error) console.warn(`[Check] Saved "${posting.job_title}" but couldn't store its score: ${error.message}`);
      return true;
    },
  };
}

/**
 * Skipped jobs that can still be spot-checked today: within the scoring limit, and at most a quarter
 * of it. Returns the reason when there are none left.
 */
export async function spotCheckAllowance(
  supabase: SupabaseClient,
  dbSettings: Record<string, unknown> | null
): Promise<number | "no_record" | "daily_limit" | "daily_checks"> {
  const limit = resolveDailyLimits(dbSettings as never).jobs;
  const timezone = dbSettings?.schedule_timezone as string | undefined;
  const checked = await spotChecksToday(supabase, timezone);
  // Without the table a check couldn't be recorded or counted.
  if (checked === null) return "no_record";
  const scoresLeft = remainingToday(limit, (await scoredToday(supabase, timezone)).count);
  if (scoresLeft === 0) return "daily_limit";
  const checksLeft = remainingToday(spotCheckLimit(limit), checked);
  return checksLeft === 0 ? "daily_checks" : Math.min(scoresLeft, checksLeft);
}

export interface SpotCheckRunOptions {
  supabase: SupabaseClient;
  recorder: SightingRecorder;
  dryRun: boolean;
  hasAiKey: boolean;
  /** LinkedIn pushed back (or was paused) this run: leave its listings alone. */
  linkedinBlocked: boolean;
  linkedinConfig?: LinkedInConfig;
  size?: number;
}

/**
 * Scores a few listings the filters skipped this run and saves any good match (rescued_by =
 * 'spot_check'). Checks count toward the daily scoring limit and use at most a quarter of it. Never throws.
 */
export async function spotCheckSkippedJobs(opts: SpotCheckRunOptions): Promise<SpotCheckResult> {
  const { supabase, recorder } = opts;
  if (opts.dryRun) return skippedCheck("dry_run");
  if (!opts.hasAiKey) return skippedCheck("no_ai_key");
  const pool = recorder.judgedSkips();
  if (pool.length === 0) return skippedCheck("nothing_skipped");

  try {
    const scoring = await loadScoringSettings(supabase);
    const allowance = await spotCheckAllowance(supabase, scoring.dbSettings);
    if (typeof allowance === "string") return skippedCheck(allowance);

    const exclude = opts.linkedinBlocked ? (e: SightingEntry) => e.source === "linkedin" : undefined;
    const picks = pickSpotCheck(pool, Math.min(opts.size ?? SPOT_CHECK_SIZE, allowance), Math.random, exclude);
    if (picks.length === 0) return skippedCheck("nothing_skipped");

    const deps = await prepareChecks(supabase, "spot_check", { linkedinConfig: opts.linkedinConfig, scoring });
    console.log(`[Spot check] Scoring ${picks.length} skipped job(s) to see if the filters missed a good match...`);
    const result = await runSpotCheck(picks, deps);

    console.log(
      `[Spot check] Checked ${result.checked} skipped job(s): ${result.rescued} good match(es) added` +
        (result.unreadable ? `, ${result.unreadable} couldn't be read` : "") +
        (result.failed ? `, ${result.failed} couldn't be scored` : "") +
        "."
    );
    for (const r of result.rescued_jobs) console.log(`  ✓ Rescued [${r.score}] ${r.title} @ ${r.company} (was ${r.reason})`);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return skippedCheck(/resume/i.test(message) ? "no_resume" : "error", message);
  }
}
