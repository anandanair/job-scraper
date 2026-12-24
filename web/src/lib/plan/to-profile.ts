import type { DreamJobProfile } from "@/types";
import { enabledDirections, type LikeTopic, type SearchPlan } from "./types";

/** Every search word of the switched-on directions: main goals first, no repeats. */
export function planTerms(plan: SearchPlan): string[] {
  const seen = new Set<string>();
  const dirs = enabledDirections(plan);
  return [...dirs.filter((d) => d.priority === "main"), ...dirs.filter((d) => d.priority === "fine")]
    .flatMap((d) => d.terms)
    .filter((t) => !seen.has(t.toLowerCase()) && Boolean(seen.add(t.toLowerCase())));
}

/** Which direction each search word (lowercase) belongs to. The first direction that has it wins. */
export function termDirections(plan: SearchPlan): Map<string, string> {
  const map = new Map<string, string>();
  const dirs = enabledDirections(plan);
  for (const d of [...dirs.filter((x) => x.priority === "main"), ...dirs.filter((x) => x.priority === "fine")]) {
    for (const t of d.terms) if (!map.has(t.toLowerCase())) map.set(t.toLowerCase(), d.id);
  }
  return map;
}

const likesAbout = (plan: SearchPlan, about: LikeTopic): string[] => plan.likes.filter((l) => l.about === about).map((l) => l.text);

/** The plan in the shape the title filters already read. */
export function planToProfile(plan: SearchPlan): DreamJobProfile {
  return {
    target_titles: planTerms(plan),
    target_seniorities: [...plan.seniority],
    workplace_models: [...(plan.locations[0]?.workModes ?? [])],
    salary_floor_min: plan.salaryFloor?.amount ?? null,
    salary_floor_currency: plan.salaryFloor?.currency,
    salary_floor_period: plan.salaryFloor?.period,
    favorite_tech_stack: likesAbout(plan, "skill"),
    dealbreaker_tech_stack: [...plan.avoidSkills],
    culture_priorities: likesAbout(plan, "company"),
    blacklisted_companies: [...plan.blockedCompanies],
    target_ats_companies: [...plan.companies],
    search_intent: plan.brief,
  };
}
