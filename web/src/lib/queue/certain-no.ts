import { planTerms } from "@/lib/plan/to-profile";
import type { SearchPlan } from "@/lib/plan/types";
import { hasWordBoundaryMatch } from "@/lib/scraper/title-relevance";
import type { SkipReason } from "@/lib/sightings/codes";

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
export function certainNo(plan: SearchPlan, job: { title: string; company: string | null }): { reason: SkipReason; detail: string } | null {
  const company = job.company ?? "";
  const blocked = plan.blockedCompanies.find((name) => hasWordBoundaryMatch(company, withoutLegalForm(name)));
  if (blocked) return { reason: "blocked_company", detail: blocked };

  const words = planTerms(plan);
  const avoided = plan.avoidSkills.find(
    (skill) => hasWordBoundaryMatch(job.title, skill) && !words.some((word) => hasWordBoundaryMatch(word, skill))
  );
  if (avoided) return { reason: "dealbreaker", detail: `"${avoided}" is in the title` };

  // No job types chosen means any type is fine.
  const wantsInternships = plan.jobTypes.length === 0 || plan.jobTypes.includes("internship") || words.some((w) => INTERNSHIP.test(w));
  if (!wantsInternships && INTERNSHIP.test(job.title)) return { reason: "seniority", detail: "Internship" };
  return null;
}
