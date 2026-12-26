import type { CompanyProfile } from "@/types";
import { enabledDirections, type PlanDirection, type SearchPlan } from "@/lib/plan/types";

export interface JobForScoring {
  job_id?: string;
  job_title: string;
  company: string;
  level?: string | null;
  location?: string | null;
  description: string;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
}

/** The directions as the prompt numbers them: D1, D2... */
export const numberedDirections = (plan: SearchPlan): { ref: string; direction: PlanDirection }[] =>
  enabledDirections(plan).map((direction, i) => ({ ref: `D${i + 1}`, direction }));

export function salaryText(job: JobForScoring): string {
  if (!job.salary_min && !job.salary_max) return "Not stated";
  const range = [job.salary_min, job.salary_max].filter(Boolean).join(" - ");
  return `${job.salary_currency || ""} ${range} per ${job.salary_period || "month"}`.trim();
}

/** Everything the posting says, for checking that quoted lines are real. */
export const postingText = (job: JobForScoring): string =>
  [job.job_title, job.company, job.level, job.location, salaryText(job), job.description].filter(Boolean).join("\n");

export function wantBlock(plan: SearchPlan): string {
  const place = plan.locations[0];
  const line = (label: string, value: string | undefined) => (value ? `- ${label}: ${value}` : "");
  const levels: Record<string, string> = {
    junior: "junior or entry level",
    mid: "mid level",
    senior: "senior",
    lead: "lead or principal",
    manager: "manager",
  };
  return [
    "Kinds of work they are looking for:",
    ...numberedDirections(plan).map(
      ({ ref, direction: d }) =>
        `${ref}. ${d.name} [${d.priority === "main" ? "main goal" : "fine for now"}] (for example: ${d.terms.slice(0, 6).join(", ")})`
    ),
    line("Level", plan.seniority.map((s) => levels[s]).join(", ")),
    line("Place", place?.name),
    line("Work setup", place?.workModes.join(", ")),
    line("Job types", plan.jobTypes.map((t) => t.replace("_", " ")).join(", ")),
    line("Work they don't want", plan.avoidWork.join(", ")),
    line("Skills they'd rather not use", plan.avoidSkills.join(", ")),
    line("Permission to work", plan.workAuthorization),
    line("What they told us", plan.brief && `"${plan.brief}"`),
  ]
    .filter(Boolean)
    .join("\n");
}

/** What was looked up about the company, as the prompt shows it. Quotes are checked against it. */
export function companyBlock(intel: CompanyProfile): string {
  const facts = [intel.industry, intel.headquarters && `based in ${intel.headquarters}`, intel.domain].filter(Boolean).join(", ");
  const pulse = intel.pulse_data;
  const parts = [
    facts && `- Facts: ${facts}`,
    intel.glassdoor_rating &&
      `- Employee rating: ${intel.glassdoor_rating}/5${intel.glassdoor_reviews_count ? ` from ${intel.glassdoor_reviews_count} reviews` : ""}`,
    intel.culture_summary && `- What employees say: ${intel.culture_summary}`,
    ...(intel.source_snippets || []).slice(0, 4).map((s) => `- "${s.title}": ${s.snippet}`),
    ...(pulse?.risk_signals || []).map((r) => `- Recent warning sign: ${r}`),
    ...(pulse?.news || []).slice(0, 3).map((n) => `- News (${n.published_at || "recent"}): ${n.title}. ${n.snippet}`),
    ...(pulse?.hn_stories || []).slice(0, 3).map((h) => `- Discussion (${h.published_at || "recent"}): ${h.title}`),
  ].filter(Boolean);
  return parts.length ? parts.join("\n") : "- Nothing was found.";
}
