import { createHash } from "node:crypto";
import type { DreamJobProfile, Resume } from "@/types";

export interface FingerprintInput {
  linkedinQueries?: string[];
  careersFutureQueries?: string[];
  sources?: string[];
  strictness?: string | null;
  targetAtsCompanies?: string[];
  dreamJobProfile?: Pick<
    DreamJobProfile,
    "blacklisted_companies" | "dealbreaker_tech_stack" | "target_seniorities" | "target_titles" | "favorite_tech_stack"
  > | null;
  /** The user's own words, notes and deal-breakers, which the title check reads. */
  guidance?: string[];
  resume?: Resume | null;
}

const norm = (list: string[] | null | undefined): string[] =>
  [...new Set((list || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))].sort();

/** Stable JSON: object keys sorted at every level. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * A short hash of everything that decides whether a listing gets skipped: every search word of the
 * plan (not only this run's, which take turns), the
 * filters, the active sources and the resume. A remembered skip is only trusted while the
 * fingerprint it was made under still matches (see job_sightings.settings_fp).
 */
export function settingsFingerprint(input: FingerprintInput): string {
  const profile = input.dreamJobProfile || null;
  const payload = {
    linkedin: norm(input.linkedinQueries),
    careersFuture: norm(input.careersFutureQueries),
    sources: norm(input.sources),
    strictness: (input.strictness || "balanced").toLowerCase(),
    ats: norm(input.targetAtsCompanies),
    blocked: norm(profile?.blacklisted_companies),
    dealbreakers: norm(profile?.dealbreaker_tech_stack),
    seniorities: norm(profile?.target_seniorities),
    titles: norm(profile?.target_titles),
    tech: norm(profile?.favorite_tech_stack),
    guidance: norm(input.guidance),
    resume: input.resume ? createHash("sha256").update(canonical(input.resume)).digest("hex") : null,
  };
  return createHash("sha256").update(canonical(payload)).digest("hex").slice(0, 16);
}
