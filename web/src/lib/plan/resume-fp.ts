import { createHash } from "node:crypto";
import { canonical } from "@/lib/sightings/fingerprint";
import type { Resume } from "@/types";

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
