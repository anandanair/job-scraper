import type { SearchPlan } from "@/lib/plan/types";
import { isBelowSalaryFloor } from "@/lib/scoring";
import { planLimits } from "@/lib/scoring/limits";
import type { ScrapedJob } from "@/lib/scraper/types";
import { limitKey } from "@/lib/sorter/questions";
import type { SorterAnswers } from "@/lib/sorter/types";
import type { JobOutcome } from "./types";

/**
 * Good, maybe or no, from the sorter's answers. This is the formula and the cut-offs that were
 * checked on the user's 40 marks (docs/phase-2-job-queue.md, step 0). The full score comes in step 4,
 * from the same answers.
 */
export const GOOD_FROM = 0.7;
export const MAYBE_FROM = 0.49;

const scale = (answers: SorterAnswers, key: string): number => {
  const answer = answers[key];
  if (answer?.kind !== "scale") throw new Error(`The sorter's answer to "${key}" is missing.`);
  return answer.value;
};

export function judge(plan: SearchPlan, answers: SorterAnswers, post: ScrapedJob): Pick<JobOutcome, "score" | "reason"> & { status: "good" | "maybe" | "no" } {
  const canGet = 0.5 * scale(answers, "skills") + 0.35 * scale(answers, "experience") + 0.15 * scale(answers, "level");
  const total = 0.5 * canGet + 0.5 * scale(answers, "work");
  const score = Math.round(total * 100);
  if (total < MAYBE_FROM) return { status: "no", score, reason: null };

  const broken = planLimits(plan).find((limit) => {
    const answer = answers[limitKey(limit.id)];
    return answer?.kind === "choice" && answer.choice === "breaks";
  });
  const floor = plan.salaryFloor;
  const reason = broken
    ? `May break: ${broken.label}`
    : floor &&
        isBelowSalaryFloor({
          salaryMin: post.salary_min,
          salaryMax: post.salary_max,
          salaryCurrency: post.salary_currency,
          salaryPeriod: post.salary_period,
          floorMin: floor.amount,
          floorCurrency: floor.currency,
          floorPeriod: floor.period,
        })
      ? "Pays less than you want"
      : null;
  return { status: total >= GOOD_FROM && !reason ? "good" : "maybe", score, reason };
}
