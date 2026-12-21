/**
 * Fixed codes for the search funnel (job_sightings). Counts and reports group by these;
 * free-text detail (e.g. "Internship role not targeted") goes in skip_detail.
 */

export const SKIP_REASONS = [
  "blocked_company",
  "dealbreaker",
  "seniority",
  "low_title_match",
  "ai_title_no",
  "keyword_mismatch",
  "non_tech",
  "daily_cap",
  "read_failed",
  "source_stopped",
  "other",
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export type SightingStage = "saved" | "known" | "skipped";

/**
 * Skips that are not a judgment about the job: it passed the filters but the daily cap was hit,
 * its page couldn't be read, or the site stopped us. These are never spot-checked, never
 * remembered as skips, and always judged again on the next run.
 */
const NOT_JUDGED: ReadonlySet<SkipReason> = new Set(["daily_cap", "read_failed", "source_stopped"]);

export function isJudgedSkip(reason: string | null | undefined): boolean {
  return Boolean(reason) && !NOT_JUDGED.has(reason as SkipReason);
}

export function isSkipReason(value: unknown): value is SkipReason {
  return typeof value === "string" && (SKIP_REASONS as readonly string[]).includes(value);
}

/** Plain labels for reports. */
export const SKIP_REASON_LABELS: Record<SkipReason, string> = {
  blocked_company: "Company you blocked",
  dealbreaker: "Has a dealbreaker",
  seniority: "Wrong seniority",
  low_title_match: "Title didn't match your searches",
  ai_title_no: "AI said the title doesn't fit",
  keyword_mismatch: "Didn't match your keywords",
  non_tech: "Looked like a non-tech job",
  daily_cap: "Today's limit was reached",
  read_failed: "Couldn't read the job page",
  source_stopped: "The site stopped us",
  other: "Other",
};

/** Optional reasons a user can give when passing on a job (jobs.pass_reason). */
export const PASS_REASONS = [
  { id: "wrong_role", label: "Wrong role" },
  { id: "too_senior", label: "Too senior" },
  { id: "too_junior", label: "Too junior" },
  { id: "location", label: "Location" },
  { id: "company", label: "Company" },
  { id: "salary", label: "Salary" },
  { id: "already_applied", label: "Already applied" },
  { id: "other", label: "Other" },
] as const;

export type PassReason = (typeof PASS_REASONS)[number]["id"];

export function isPassReason(value: unknown): value is PassReason {
  return typeof value === "string" && PASS_REASONS.some((r) => r.id === value);
}
