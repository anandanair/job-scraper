import { enabledDirections, type SearchPlan } from "@/lib/plan/types";
import { FINE_FOR_NOW_PENALTY, clampScore, isBelowSalaryFloor, likeShare, RESUME_SUBSCORE_MAX, SORTER_WANT_MAX } from "@/lib/scoring";
import { likeKey, limitKey, OTHER_WORK } from "@/lib/sorter/questions";
import type { Sorter, SorterAnswers } from "@/lib/sorter/types";
import type { JobLikeCheck, JobLimitCheck, ScoreBreakdown } from "@/types";
import { planLimits, type PlanLimit } from "./limits";
import { numberedDirections } from "./prompt";

/**
 * The full score of a job, worked out in code from the sorter's answers. The same number decides
 * the percentage and whether the job is good, maybe or no. The formula and the cut-offs were set on
 * jobs the user marked, so change them only together with a new check
 * (docs/phase-2-job-queue.md, step 4).
 */
export const CUT_OFFS: Record<Sorter["id"], { good: number; maybe: number }> = {
  // The two score a little differently on the same jobs.
  main: { good: 70, maybe: 60 },
  google: { good: 65, maybe: 56 },
};

export type Verdict = "good" | "maybe" | "no";

export interface JobScore {
  verdict: Verdict;
  /** Why it is only a maybe, or left out. Null for a good match. */
  reason: string | null;
  resume_score: number;
  dream_score: number;
  total_score: number;
  score_breakdown: ScoreBreakdown;
}

/** What code compares with the plan by itself. */
export interface PostedPay {
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
}

/** Most of the "work" points for a job that is none of the plan's kinds of work. */
const OTHER_WORK_MAX = 0.25;
/** The setup's share of its points when the post doesn't say, and for hybrid when it isn't what they want. */
const SETUP_UNSTATED = 0.67;
const SETUP_HALFWAY = 0.33;

function scale(answers: SorterAnswers, key: string): number {
  const answer = answers[key];
  if (answer?.kind !== "scale") throw new Error(`The sorter's answer to "${key}" is missing.`);
  return answer.value;
}

function choice(answers: SorterAnswers, key: string): string {
  const answer = answers[key];
  if (answer?.kind !== "choice") throw new Error(`The sorter's answer to "${key}" is missing.`);
  return answer.choice;
}

/** "Can you get it", from the resume questions. Also used alone, for a tailored resume. */
export function resumeScores(answers: SorterAnswers): { score: number; parts: Record<keyof typeof RESUME_SUBSCORE_MAX, number> } {
  const share = {
    hard_skills_score: scale(answers, "skills"),
    experience_score: scale(answers, "experience"),
    seniority_score: scale(answers, "level"),
    culture_fit_score: scale(answers, "industry"),
  };
  return points(share, RESUME_SUBSCORE_MAX);
}

/** Shares of 0 to 1 as points. The sum is rounded once, so the parts can't push it up or down. */
function points<K extends string>(share: Record<K, number>, maxima: Record<K, number>): { score: number; parts: Record<K, number> } {
  const keys = Object.keys(maxima) as K[];
  return {
    score: clampScore(keys.reduce((sum, key) => sum + share[key] * maxima[key], 0)),
    parts: Object.fromEntries(keys.map((key) => [key, clampScore(share[key] * maxima[key], maxima[key])])) as Record<K, number>,
  };
}

function setupShare(plan: SearchPlan, said: string): number {
  const wanted = new Set<string>(plan.locations.flatMap((l) => l.workModes));
  if (wanted.size === 0 || said === "unstated") return SETUP_UNSTATED;
  if (wanted.has(said)) return 1;
  return said === "hybrid" ? SETUP_HALFWAY : 0;
}

function likesFrom(plan: SearchPlan, answers: SorterAnswers): JobLikeCheck[] {
  return plan.likes.map((like, i) => {
    const said = choice(answers, likeKey(i));
    return { like: like.text, weight: like.weight, status: said === "yes" || said === "no" ? said : "unknown", quote: null };
  });
}

function paysTooLittle(plan: SearchPlan, pay: PostedPay): boolean {
  const floor = plan.salaryFloor;
  return Boolean(
    floor &&
      isBelowSalaryFloor({
        salaryMin: pay.salary_min,
        salaryMax: pay.salary_max,
        salaryCurrency: pay.salary_currency,
        salaryPeriod: pay.salary_period,
        floorMin: floor.amount,
        floorCurrency: floor.currency,
        floorPeriod: floor.period,
      })
  );
}

/** Limits the job breaks or may break. The sorter can't quote the post, so there is no line yet. */
function limitsFrom(plan: SearchPlan, answers: SorterAnswers, pay: PostedPay): { limit: PlanLimit; status: JobLimitCheck["status"] }[] {
  const statusOf = (limit: PlanLimit): JobLimitCheck["status"] | null => {
    if (limit.kind === "salary") return paysTooLittle(plan, pay) ? "broken" : null;
    const said = choice(answers, limitKey(limit.id));
    return said === "breaks" ? "broken" : said === "unclear" ? "unclear" : null;
  };
  return planLimits(plan).flatMap((limit) => {
    const status = statusOf(limit);
    return status ? [{ limit, status }] : [];
  });
}

/** What a maybe is missing most, in plain words. */
function weakestPart(answers: SorterAnswers, fitsKind: boolean): string {
  if (!fitsKind) return "Not quite one of the kinds of work you want";
  const parts: [number, string][] = [
    [scale(answers, "work"), "The daily work is only partly what you want"],
    [scale(answers, "skills"), "You have only part of the skills it asks for"],
    [scale(answers, "experience"), "Your experience is only a partial match"],
    [scale(answers, "level"), "The level isn't quite yours"],
    [scale(answers, "level_wanted"), "Not quite the level you want"],
  ];
  return parts.reduce((low, part) => (part[0] < low[0] ? part : low))[1];
}

/** Throws when an answer is missing: a score from half the answers can't be trusted. */
export function scoreFromAnswers(
  plan: SearchPlan,
  answers: SorterAnswers,
  job: PostedPay,
  { sorter, planVersion }: { sorter: Sorter["id"]; planVersion: number | null }
): JobScore {
  const resume = resumeScores(answers);
  const hasKinds = enabledDirections(plan).length > 0;
  const kind = hasKinds ? choice(answers, "kind") : OTHER_WORK;
  const direction = numberedDirections(plan).find((d) => d.ref === kind)?.direction ?? null;
  const likes = likesFrom(plan, answers);
  const work = scale(answers, "work");

  const want = points(
    {
      want_direction_score: hasKinds && !direction ? Math.min(work, OTHER_WORK_MAX) : work,
      want_level_score: scale(answers, "level_wanted"),
      want_setup_score: setupShare(plan, choice(answers, "setup")),
      want_likes_score: likeShare(likes),
    },
    SORTER_WANT_MAX
  );
  const wantScore = clampScore(want.score - (direction?.priority === "fine" ? FINE_FOR_NOW_PENALTY : 0));
  const total = clampScore((resume.score + wantScore) / 2);

  const limits = limitsFrom(plan, answers, job);
  const broken = limits.find((l) => l.status === "broken")?.limit;
  const cutOff = CUT_OFFS[sorter];
  const verdict: Verdict = total < cutOff.maybe ? "no" : total < cutOff.good || broken ? "maybe" : "good";
  const reason =
    verdict === "good"
      ? null
      : broken
        ? broken.kind === "salary"
          ? "Pays less than you want"
          : `May break: ${broken.label}`
        : weakestPart(answers, !hasKinds || direction !== null);

  return {
    verdict,
    reason,
    resume_score: resume.score,
    dream_score: wantScore,
    total_score: total,
    score_breakdown: {
      scored_by: "sorter",
      ...resume.parts,
      ...want.parts,
      direction: direction?.id ?? null,
      direction_name: direction?.name ?? null,
      direction_priority: direction?.priority ?? null,
      limits: limits.map(({ limit, status }) => ({ limit: limit.label, status, quote: null })),
      likes,
      plan_version: planVersion,
      matched_skills: [],
      skill_gaps: [],
    },
  };
}
