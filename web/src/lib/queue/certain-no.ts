import { planTerms } from "@/lib/plan/to-profile";
import type { SearchPlan } from "@/lib/plan/types";
import { hasWordBoundaryMatch } from "@/lib/scraper/word-match";

const LEGAL_FORM = /[\s,]+(pte\.?|pvt\.?|ltd\.?|limited|inc\.?|llc|llp|plc|corp\.?|gmbh|co\.)$/i;

function withoutLegalForm(company: string): string {
  let name = company.trim();
  while (LEGAL_FORM.test(name)) name = name.replace(LEGAL_FORM, "");
  return name;
}

const INTERNSHIP = /\b(interns?|internships?)\b/i;

/**
 * The only reasons to leave a job out without any AI: things the user ruled out themselves and the
 * title or company shows for certain. An unclear title is never a reason; it only waits longer.
 */
export function certainNo(plan: SearchPlan, job: { title: string; company: string | null }): "blocked_company" | "avoided_skill" | "internship" | null {
  const company = job.company ?? "";
  if (plan.blockedCompanies.some((name) => hasWordBoundaryMatch(company, withoutLegalForm(name)))) return "blocked_company";

  const words = planTerms(plan);
  const avoided = plan.avoidSkills.some(
    (skill) => hasWordBoundaryMatch(job.title, skill) && !words.some((word) => hasWordBoundaryMatch(word, skill))
  );
  if (avoided) return "avoided_skill";

  // No job types chosen means any type is fine.
  const wantsInternships = plan.jobTypes.length === 0 || plan.jobTypes.includes("internship") || words.some((w) => INTERNSHIP.test(w));
  return !wantsInternships && INTERNSHIP.test(job.title) ? "internship" : null;
}
