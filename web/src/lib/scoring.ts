/**
 * Deterministic score finalisation for LLM job evaluations.
 *
 * The LLM returns top-level `resume_score` / `dream_score` plus rubric sub-scores. Job
 * descriptions are untrusted scraped text, so a posting could try to talk the model into a
 * high top-level score. These helpers make the stored scores follow the rubric in code:
 *
 *  - each sub-score is clamped to its rubric range;
 *  - a top-level score can never exceed the sum of its sub-scores (when they are present);
 *  - the documented dream-score caps (seniority downgrade / salary floor <= 40, low company
 *    rating <= 50) are enforced here, not only requested in the prompt;
 *  - a genuine dream score of 0 stays 0.
 */

export const RESUME_SUBSCORE_MAX = {
  hard_skills_score: 40,
  experience_score: 35,
  seniority_score: 15,
  culture_fit_score: 10,
} as const;

export const DREAM_SUBSCORE_MAX = {
  dream_craft_score: 35,
  dream_workplace_score: 25,
  dream_seniority_score: 20,
  dream_culture_score: 20,
} as const;

export const DOWNGRADE_CAP = 40;
export const SALARY_FLOOR_CAP = 40;
export const LOW_RATING_CAP = 50;
export const LOW_RATING_THRESHOLD = 3.0;

export const CAREER_DOWNGRADE_FLAG =
  "Career Downgrade: Scope of work and requirements reflect an Entry-Level/Junior role (below candidate Mid/Senior target).";
export const BELOW_SALARY_FLOOR_FLAG =
  "Below Salary Floor: Stated compensation is below candidate minimum acceptable floor.";

/** Returns a finite number or null (so 0 stays 0 and garbage becomes null). */
export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function clampScore(value: number, max = 100): number {
  return Math.max(0, Math.min(max, Math.round(value)));
}

function sumSubscores(
  breakdown: Record<string, unknown>,
  maxima: Record<string, number>
): { sum: number; clamped: Record<string, number> } | null {
  const clamped: Record<string, number> = {};
  let sum = 0;
  for (const [key, max] of Object.entries(maxima)) {
    const n = toFiniteNumber(breakdown[key]);
    if (n === null) return null; // incomplete rubric: cannot verify
    clamped[key] = clampScore(n, max);
    sum += clamped[key];
  }
  return { sum, clamped };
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

export interface FinalizeScoresInput {
  /** Parsed LLM JSON. */
  parsed: { resume_score?: unknown; dream_score?: unknown; score_breakdown?: Record<string, unknown> | null };
  isDreamMode: boolean;
  glassdoorRating?: number | null;
  salary?: SalaryFloorInput | null;
}

export interface FinalizedScores {
  resume_score: number;
  dream_score: number | null;
  total_score: number;
  /** Red flags to add (deterministic caps that the model did not already report). */
  added_red_flags: string[];
  /** Clamped sub-scores to store back into the breakdown. */
  subscores: Record<string, number>;
}

export function computeTotalScore(resumeScore: number, dreamScore: number | null | undefined): number {
  if (dreamScore === null || dreamScore === undefined || !Number.isFinite(dreamScore)) {
    return clampScore(resumeScore);
  }
  return clampScore(resumeScore * 0.5 + dreamScore * 0.5);
}

export function finalizeJobScores(input: FinalizeScoresInput): FinalizedScores {
  const breakdown = (input.parsed.score_breakdown || {}) as Record<string, unknown>;
  const redFlags = Array.isArray(breakdown.red_flags) ? breakdown.red_flags.map(String) : [];
  const addedRedFlags: string[] = [];
  const subscores: Record<string, number> = {};

  // --- Resume (ATS) score
  const modelResume = toFiniteNumber(input.parsed.resume_score);
  const resumeRubric = sumSubscores(breakdown, RESUME_SUBSCORE_MAX);
  let resumeScore: number;
  if (resumeRubric) {
    Object.assign(subscores, resumeRubric.clamped);
    resumeScore = modelResume === null ? resumeRubric.sum : Math.min(clampScore(modelResume), resumeRubric.sum);
  } else {
    resumeScore = modelResume === null ? 0 : clampScore(modelResume);
  }
  resumeScore = clampScore(resumeScore);

  // --- Dream score
  let dreamScore: number | null = null;
  if (input.isDreamMode) {
    const modelDream = toFiniteNumber(input.parsed.dream_score);
    const dreamRubric = sumSubscores(breakdown, DREAM_SUBSCORE_MAX);
    if (dreamRubric) {
      Object.assign(subscores, dreamRubric.clamped);
      dreamScore = modelDream === null ? dreamRubric.sum : Math.min(clampScore(modelDream), dreamRubric.sum);
    } else if (modelDream !== null) {
      dreamScore = clampScore(modelDream);
    }

    if (dreamScore !== null) {
      const hasFlag = (prefix: string) => redFlags.some((f) => f.toLowerCase().startsWith(prefix));

      const isDowngrade = subscores.dream_seniority_score === 0 || hasFlag("career downgrade");
      if (isDowngrade) {
        dreamScore = Math.min(dreamScore, DOWNGRADE_CAP);
        if (!hasFlag("career downgrade")) addedRedFlags.push(CAREER_DOWNGRADE_FLAG);
      }

      const belowFloor = (input.salary && isBelowSalaryFloor(input.salary)) || hasFlag("below salary floor");
      if (belowFloor) {
        dreamScore = Math.min(dreamScore, SALARY_FLOOR_CAP);
        if (!hasFlag("below salary floor")) addedRedFlags.push(BELOW_SALARY_FLOOR_FLAG);
      }

      const rating = toFiniteNumber(input.glassdoorRating);
      if (rating !== null && rating > 0 && rating < LOW_RATING_THRESHOLD) {
        dreamScore = Math.min(dreamScore, LOW_RATING_CAP);
      }
      dreamScore = clampScore(dreamScore);
    }
  }

  return {
    resume_score: resumeScore,
    dream_score: dreamScore,
    total_score: computeTotalScore(resumeScore, dreamScore),
    added_red_flags: addedRedFlags,
    subscores,
  };
}
