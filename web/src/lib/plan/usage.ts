import { SEARCHES_PER_RUN } from "./rotation";
import { planTerms } from "./to-profile";
import type { PlanSourceId, SearchPlan } from "./types";

/** The parts of a plan that decide how much a day of searching and scoring costs. */
export interface PlanUsage {
  sources: PlanSourceId[];
  /** Searches per run on each site that takes one search word at a time. */
  searches: number;
  dreamMode: boolean;
}

export function planUsage(plan: SearchPlan): PlanUsage {
  return {
    sources: plan.sources.filter((s) => s.enabled).map((s) => s.id),
    searches: Math.min(SEARCHES_PER_RUN, planTerms(plan).length),
    dreamMode: plan.dreamMode,
  };
}
