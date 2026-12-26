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
