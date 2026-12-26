import { createHash } from "node:crypto";
import type { Resume } from "@/types";

/** Stable JSON: object keys sorted at every level. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * A short hash of what the resume says about someone's work. Contact details, layout and
 * projects are left out, so changing those doesn't suggest looking at the plan again.
 */
export function resumeFingerprint(resume: Partial<Resume> | null | undefined): string | null {
  if (!resume) return null;
  const { professional_title, summary, skills, experience, education, certifications, languages } = resume;
  return createHash("sha256")
    .update(canonical({ professional_title, summary, skills, experience, education, certifications, languages }))
    .digest("hex")
    .slice(0, 16);
}
