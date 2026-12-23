import type { Job } from "@/types";

/** Some sites save "Not specified" instead of leaving a field empty: treat that as empty. */
export function realValue(value: string | null | undefined): string | null {
  return value && !/^not (specified|applicable)$/i.test(value.trim()) ? value : null;
}

/** "SGD 6k–8.5k", or null when the pay isn't known. */
export function shortSalary(job: Pick<Job, "salary_min" | "salary_max" | "salary_currency">): string | null {
  if (!job.salary_min && !job.salary_max) return null;
  const range = [job.salary_min, job.salary_max]
    .filter(Boolean)
    .map((n) => (Number(n) >= 1000 ? `${Math.round(Number(n) / 100) / 10}k` : String(n)))
    .join("–");
  return `${job.salary_currency || ""} ${range}`.trim();
}
