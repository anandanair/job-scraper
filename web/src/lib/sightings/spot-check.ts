import type { ScrapedJob } from "@/lib/scraper/types";
import type { JobEvaluation, ScoreableJob } from "@/lib/scoring/score-one";
import { isJudgedSkip, type SkipReason } from "./codes";
import type { SightingEntry } from "./recorder";

/** Skipped jobs scored per run. */
export const SPOT_CHECK_SIZE = 5;
/** A checked job at or above this total score was a good match the filters missed: it is saved. */
export const RESCUE_SCORE = 50;
/** AI failures in a row after which the check stops (outage or bad key). */
const MAX_AI_FAILURES = 2;

/**
 * Picks up to `n` skipped listings to score, spread across skip reasons: reasons are taken in
 * turn (in random order), and a random listing within each. Not-judged skips are never picked.
 */
export function pickSpotCheck(
  skips: SightingEntry[],
  n = SPOT_CHECK_SIZE,
  random: () => number = Math.random,
  exclude?: (entry: SightingEntry) => boolean
): SightingEntry[] {
  const shuffle = <T,>(list: T[]): T[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const groups = new Map<SkipReason, SightingEntry[]>();
  for (const e of skips) {
    if (!e.skipReason || !isJudgedSkip(e.skipReason) || exclude?.(e)) continue;
    const list = groups.get(e.skipReason) ?? [];
    list.push(e);
    groups.set(e.skipReason, list);
  }
  const queues = shuffle([...groups.values()]).map(shuffle);
  const picks: SightingEntry[] = [];
  while (picks.length < n && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next) picks.push(next);
      if (picks.length >= n) break;
    }
  }
  return picks;
}

export interface SpotCheckDeps {
  /** The full posting, or null when it can't be read (gone, blocked, empty). */
  readPosting: (entry: SightingEntry) => Promise<ScrapedJob | null>;
  /** Scores the job without saving. Null when the AI gave no usable result; may throw. */
  evaluate: (job: ScoreableJob) => Promise<JobEvaluation | null>;
  /** Stores the check result on the listing's sightings. */
  recordCheck: (entry: SightingEntry, score: number) => Promise<void>;
  /** Saves a good match as a job with its scores. Returns false when it couldn't be saved. */
  saveRescue: (entry: SightingEntry, posting: ScrapedJob, evaluation: JobEvaluation) => Promise<boolean>;
}

export interface RescuedJob {
  job_id: string;
  title: string | null;
  company: string | null;
  source: string;
  reason: SkipReason | null;
  score: number;
}

export interface SpotCheckResult {
  checked: number;
  rescued: number;
  /** Postings we couldn't read. */
  unreadable: number;
  /** AI calls that gave no result. */
  failed: number;
  by_reason: Partial<Record<SkipReason, { checked: number; rescued: number }>>;
  /** Every score, good or not. */
  scores: { job_id: string; source: string; score: number }[];
  rescued_jobs: RescuedJob[];
  /** Why the check didn't run, when it didn't. */
  skipped?: string;
}

/** Why a spot check didn't run, in plain words (log and run report). */
export const SPOT_CHECK_SKIP_LABELS: Record<string, string> = {
  dry_run: "this was a dry run",
  no_ai_key: "no AI key is set up",
  nothing_skipped: "no skipped jobs could be checked",
  daily_limit: "today's scoring limit was already used",
  daily_checks: "today's checks of skipped jobs are done",
  no_record: "Shortlisted couldn't read its list of skipped jobs",
  no_resume: "there's no resume to score against",
  error: "something went wrong",
};

export const emptySpotCheck = (skipped?: string): SpotCheckResult => ({
  checked: 0,
  rescued: 0,
  unreadable: 0,
  failed: 0,
  by_reason: {},
  scores: [],
  rescued_jobs: [],
  ...(skipped ? { skipped } : {}),
});

function toScoreable(entry: SightingEntry, posting: ScrapedJob): ScoreableJob {
  return {
    job_id: entry.listingId,
    job_title: posting.job_title || entry.title || "",
    company: posting.company || entry.company || "",
    description: posting.description || "",
    level: posting.level,
    location: posting.location || entry.location,
    application_url: posting.application_url || entry.url,
    salary_min: posting.salary_min,
    salary_max: posting.salary_max,
    salary_currency: posting.salary_currency,
    salary_period: posting.salary_period,
  };
}

/** Scores each pick in turn, records the score and saves good matches. Never throws. */
export async function runSpotCheck(picks: SightingEntry[], deps: SpotCheckDeps): Promise<SpotCheckResult> {
  const result = emptySpotCheck();
  let aiFailuresInARow = 0;

  for (const entry of picks) {
    if (aiFailuresInARow >= MAX_AI_FAILURES) break;
    const posting = await deps.readPosting(entry).catch(() => null);
    if (!posting?.description?.trim()) {
      result.unreadable++;
      continue;
    }

    let evaluation: JobEvaluation | null = null;
    try {
      evaluation = await deps.evaluate(toScoreable(entry, posting));
    } catch (err) {
      console.warn(`[Spot check] Couldn't score "${entry.title}": ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!evaluation) {
      result.failed++;
      aiFailuresInARow++;
      continue;
    }
    aiFailuresInARow = 0;

    const score = evaluation.total_score;
    const reason = entry.skipReason;
    const bucket = reason ? (result.by_reason[reason] ??= { checked: 0, rescued: 0 }) : null;
    result.checked++;
    if (bucket) bucket.checked++;
    result.scores.push({ job_id: entry.listingId, source: entry.source, score });
    await deps.recordCheck(entry, score).catch(() => {});

    if (score >= RESCUE_SCORE && (await deps.saveRescue(entry, posting, evaluation).catch(() => false))) {
      result.rescued++;
      if (bucket) bucket.rescued++;
      result.rescued_jobs.push({
        job_id: entry.listingId,
        title: posting.job_title || entry.title,
        company: posting.company || entry.company,
        source: entry.source,
        reason,
        score,
      });
    }
  }
  return result;
}
