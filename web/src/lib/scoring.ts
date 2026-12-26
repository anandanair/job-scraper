import type { JobLikeCheck, ScoreBreakdown } from "@/types";

/**
 * Turns an AI evaluation into the stored scores, in code. Every job has two parts:
 *  - "Can you get it" (`resume_score`): the resume against the requirements.
 *  - "Is it what you want" (`dream_score`): the job against the user's search plan.
 * The headline (`total_score`) is half of each, held below a good match when the job breaks a
 * limit or either part is weak. Job descriptions are untrusted scraped text, so scores come from
 * clamped sub-scores, never from a total the model states.
 */

export const RESUME_SUBSCORE_MAX = {
  hard_skills_score: 40,
  experience_score: 35,
  seniority_score: 15,
  culture_fit_score: 10,
} as const;

export const WANT_SUBSCORE_MAX = {
  want_direction_score: 40,
  want_level_score: 15,
  want_setup_score: 15,
  want_likes_score: 20,
  want_company_score: 10,
} as const;

/**
 * The "want" part of jobs scored by the sorter. The company's points are shared out over the other
 * parts, because the company isn't looked up for a score.
 */
export const SORTER_WANT_MAX = {
  want_direction_score: 44,
  want_level_score: 17,
  want_setup_score: 17,
  want_likes_score: 22,
} as const;

/** A headline of this or more is a good match. */
export const GOOD_MATCH = 50;
/** Each part of a good match must reach this. */
export const MIN_PART = 40;
/** Taken off the "want" part for work that is only fine for now. */
export const FINE_FOR_NOW_PENALTY = 10;
/** What a like counts when nothing was said about it: neither for nor against. */
const UNKNOWN_LIKE = 0.7;
/** Returns a finite number or null (so 0 stays 0 and garbage becomes null). */
export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function clampScore(value: number, max = 100): number {
  return Math.max(0, Math.min(max, Math.round(value)));
}

/** How well the likes are met, 0 to 1: an important one counts double. Neutral when there are none. */
export function likeShare(likes: JobLikeCheck[]): number {
  const worth = { yes: 1, unknown: UNKNOWN_LIKE, no: 0 };
  let [points, total] = [0, 0];
  for (const l of likes) {
    const weight = l.weight === "important" ? 2 : 1;
    points += weight * worth[l.status];
    total += weight;
  }
  return total ? points / total : UNKNOWN_LIKE;
}

const PERIODS_PER_YEAR: Record<string, number> = {
  year: 1,
  annual: 1,
  annually: 1,
  yearly: 1,
  month: 12,
  monthly: 12,
  week: 52,
  weekly: 52,
  day: 260,
  daily: 260,
  hour: 2080,
  hourly: 2080,
};

/** Annualises an amount; returns null for unknown periods. */
export function annualize(amount: number, period: string | null | undefined): number | null {
  const factor = PERIODS_PER_YEAR[(period || "month").trim().toLowerCase()];
  return factor ? amount * factor : null;
}

export interface SalaryFloorInput {
  salaryMax?: number | null;
  salaryMin?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: string | null;
  floorMin?: number | null;
  floorCurrency?: string | null;
  floorPeriod?: string | null;
}

/**
 * True only when the posting discloses pay in the same currency as the floor and its maximum
 * is clearly below the floor. Undisclosed pay or a currency mismatch returns false (neutral).
 */
export function isBelowSalaryFloor(input: SalaryFloorInput): boolean {
  const floor = toFiniteNumber(input.floorMin);
  const top = toFiniteNumber(input.salaryMax) ?? toFiniteNumber(input.salaryMin);
  if (!floor || floor <= 0 || !top || top <= 0) return false;
  const postingCurrency = (input.salaryCurrency || "").trim().toUpperCase();
  const floorCurrency = (input.floorCurrency || "").trim().toUpperCase();
  if (!postingCurrency || !floorCurrency || postingCurrency !== floorCurrency) return false;
  const postingAnnual = annualize(top, input.salaryPeriod);
  const floorAnnual = annualize(floor, input.floorPeriod);
  if (postingAnnual === null || floorAnnual === null) return false;
  return postingAnnual < floorAnnual;
}

/**
 * The headline score. Without a "want" part (jobs scored before search plans) it is the resume
 * score, as it was then.
 */
export function computeHeadline(resumeScore: number, wantScore: number | null | undefined, breaksLimit: boolean): number {
  if (wantScore === null || wantScore === undefined || !Number.isFinite(wantScore)) return clampScore(resumeScore);
  const average = clampScore(resumeScore * 0.5 + wantScore * 0.5);
  const held = breaksLimit || resumeScore < MIN_PART || wantScore < MIN_PART;
  return held ? Math.min(average, GOOD_MATCH - 1) : average;
}

/** What a job needs for its headline to be worked out again after its resume score changed. */
export interface ScoredJob {
  resume_score?: number | null;
  dream_score?: number | null;
  total_score?: number | null;
  score_breakdown?: ScoreBreakdown | null;
}

/**
 * The headline after a tailored resume was scored. Tailoring changes only "can you get it", so
 * the stored "want" score and broken limits still count. Jobs scored before search plans keep
 * the rule they were scored with.
 */
export function headlineAfterTailoring(newResumeScore: number, job: ScoredJob): number {
  // The sorter's scores aren't held down: a job that may break a limit is on the list because the user put it there.
  if (job.score_breakdown?.scored_by === "sorter") return clampScore((newResumeScore + (job.dream_score ?? newResumeScore)) / 2);
  const limits = job.score_breakdown?.limits;
  if (limits) return computeHeadline(newResumeScore, job.dream_score, limits.some((l) => l.status === "broken"));
  const wasBlended = job.dream_score != null && job.total_score != null && job.total_score !== job.resume_score;
  return clampScore(wasBlended ? newResumeScore * 0.5 + job.dream_score! * 0.5 : newResumeScore);
}
