import type { DreamJobProfile, Experience, Resume } from "@/types";
import { MAX_SEARCH_QUERIES } from "@/lib/setup/setupSteps";

/** What a parsed resume says about someone's work: titles, place, level and skills, without AI. */

export type Seniority = "junior" | "mid" | "senior" | "lead" | "manager";

export interface SearchSuggestions {
  queries: string[];
  location: string | null;
  dreamProfile: Pick<DreamJobProfile, "target_titles" | "target_seniorities" | "favorite_tech_stack">;
}

export type ResumeLike = Pick<Resume, "location" | "skills" | "experience" | "professional_title" | "summary"> &
  Partial<Pick<Resume, "certifications">>;

const MAX_FAVORITE_TECH = 8;
const MAX_QUERY_LENGTH = 80;

const isPresent = (value: string | null | undefined) =>
  !value || /present|current|now|ongoing/i.test(value);

/** Most recent visible role: an open-ended one if there is one, else the first listed (parsers list newest first). */
export function latestExperience(experience: Experience[] | null | undefined): Experience | null {
  const visible = (experience || []).filter((e) => e && !e.hidden && e.job_title?.trim());
  if (visible.length === 0) return null;
  return visible.find((e) => isPresent(e.end_date)) || visible[0];
}

export interface SetupResumeSummary {
  name: string | null;
  latestRole: string | null;
  latestCompany: string | null;
  experienceCount: number;
  skillsCount: number;
  /** Lines the reader couldn't place (kept in an "Other" section). */
  unplacedCount?: number;
}

/** What the setup summary card shows after a resume is parsed. */
export function summarizeResumeForSetup(
  resume: Partial<Pick<Resume, "name" | "skills" | "experience">> | null | undefined
): SetupResumeSummary {
  const latest = latestExperience(resume?.experience);
  const name = resume?.name?.trim();
  return {
    name: name && name !== "NA" ? name : null,
    latestRole: latest?.job_title?.trim() || null,
    latestCompany: latest?.company?.trim() || null,
    experienceCount: (resume?.experience || []).filter((e) => e && !e.hidden).length,
    skillsCount: (resume?.skills || []).length,
  };
}

/** Rough seniority from a job title. */
export function inferSeniority(title: string | null | undefined): Seniority {
  const t = (title || "").toLowerCase();
  if (/\b(head|director|vp|vice president|manager)\b/.test(t)) return "manager";
  if (/\b(lead|principal|staff|architect)\b/.test(t)) return "lead";
  if (/\b(senior|sr\.?)\b/.test(t)) return "senior";
  if (/\b(junior|jr\.?|intern|graduate|trainee|entry)\b/.test(t)) return "junior";
  return "mid";
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = value.replace(/\s+/g, " ").trim();
  if (!title || title.length > MAX_QUERY_LENGTH) return null;
  return title;
}

function uniqueTitles(values: unknown[], limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const title = cleanTitle(v);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title);
    if (out.length >= limit) break;
  }
  return out;
}

function cleanLocation(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const loc = value.replace(/\s+/g, " ").trim();
  if (!loc || /^(n\/?a|none|null|remote)$/i.test(loc)) return null;
  return loc.slice(0, 120);
}

/** Suggestions from the resume alone: latest title (+ professional title), resume location, top skills. */
export function buildRuleSuggestions(resume: ResumeLike): SearchSuggestions {
  const latest = latestExperience(resume.experience);
  const queries = uniqueTitles([latest?.job_title, resume.professional_title], MAX_SEARCH_QUERIES);
  const location = cleanLocation(resume.location) || cleanLocation(latest?.location);
  return {
    queries,
    location,
    dreamProfile: {
      target_titles: queries,
      target_seniorities: [inferSeniority(latest?.job_title || resume.professional_title)],
      favorite_tech_stack: uniqueTitles(resume.skills || [], MAX_FAVORITE_TECH),
    },
  };
}

/** The parts of a resume that say what kind of work someone does, as short plain text for a prompt. */
export function resumeDigest(resume: ResumeLike): string {
  const roles = (resume.experience || [])
    .filter((e) => e && !e.hidden && e.job_title)
    .slice(0, 4)
    .map((e) => {
      const bullets = (e.bullets?.length ? e.bullets : (e.description || "").split("\n"))
        .map((b) => b.trim())
        .filter(Boolean)
        .slice(0, 3)
        .map((b) => `    · ${b.slice(0, 160)}`)
        .join("\n");
      return `- ${e.job_title} at ${e.company || "?"} (${e.start_date || "?"} – ${e.end_date || "present"})${bullets ? `\n${bullets}` : ""}`;
    })
    .join("\n");
  const skills = (resume.skills || []).slice(0, 40).join(", ");
  const certs = (resume.certifications || [])
    .filter((c) => c && !c.hidden && c.name)
    .slice(0, 8)
    .map((c) => c.name)
    .join(", ");

  return `Recent roles (newest first, with a few highlights):
${roles || "- none listed"}

Headline: ${resume.professional_title || "-"}
Skills: ${skills || "-"}
Certifications: ${certs || "-"}
Summary: ${(resume.summary || "").slice(0, 800) || "-"}`;
}

export type SuggestionLLM = (options: {
  prompt: string;
  systemPrompt?: string;
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
  reasoningEffort?: "low" | "medium";
  maxTokens?: number;
  timeoutMs?: number;
}) => Promise<string>;
