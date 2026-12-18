import type { DreamJobProfile, Experience, Resume } from "@/types";
import { MAX_SEARCH_QUERIES } from "@/lib/setup/setupSteps";

/**
 * Setup step 4 pre-fill: job-title searches, location and a starter Dream Hunter profile
 * worked out from the parsed resume. One small AI call, with a rules-only fallback so the
 * step never fails because of it.
 */

export type Seniority = "junior" | "mid" | "senior" | "lead" | "manager";

export interface SearchSuggestions {
  queries: string[];
  location: string | null;
  dreamProfile: Pick<DreamJobProfile, "target_titles" | "target_seniorities" | "favorite_tech_stack">;
  source: "ai" | "rules";
}

type ResumeLike = Pick<Resume, "location" | "skills" | "experience" | "professional_title" | "summary">;

const SENIORITIES: readonly Seniority[] = ["junior", "mid", "senior", "lead", "manager"];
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
    source: "rules",
  };
}

/**
 * Merges an AI answer with the rule-based fallback. Bad or missing fields fall back field by field,
 * so a half-good answer still helps.
 */
export function normalizeSuggestions(raw: unknown, fallback: SearchSuggestions): SearchSuggestions {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const aiQueries = Array.isArray(obj.queries) ? uniqueTitles(obj.queries, MAX_SEARCH_QUERIES) : [];
  const queries = aiQueries.length > 0 ? aiQueries : fallback.queries;

  const aiSeniorities = Array.isArray(obj.seniorities)
    ? (obj.seniorities.filter((s): s is Seniority => SENIORITIES.includes(s as Seniority)) as Seniority[])
    : [];
  const aiTech = Array.isArray(obj.favorite_tech) ? uniqueTitles(obj.favorite_tech, MAX_FAVORITE_TECH) : [];

  return {
    queries,
    // Location always comes from the resume, never from the AI.
    location: fallback.location,
    dreamProfile: {
      target_titles: queries,
      target_seniorities: aiSeniorities.length > 0 ? Array.from(new Set(aiSeniorities)) : fallback.dreamProfile.target_seniorities,
      favorite_tech_stack: aiTech.length > 0 ? aiTech : fallback.dreamProfile.favorite_tech_stack,
    },
    source: aiQueries.length > 0 ? "ai" : fallback.source,
  };
}

export function buildSuggestionPrompt(resume: ResumeLike, intent = ""): string {
  const wants = intent.trim().slice(0, 600);
  const roles = (resume.experience || [])
    .filter((e) => e && !e.hidden && e.job_title)
    .slice(0, 5)
    .map((e) => `- ${e.job_title} at ${e.company || "?"} (${e.start_date || "?"} – ${e.end_date || "present"})`)
    .join("\n");
  const skills = (resume.skills || []).slice(0, 30).join(", ");

  return `Suggest job searches for this candidate on LinkedIn.
${wants ? `
What the candidate says they want (their own words; follow it, it matters more than the resume):
"""
${wants}
"""
` : ""}
Recent roles (newest first):
${roles || "- none listed"}

Professional title: ${resume.professional_title || "-"}
Location on resume: ${resume.location || "-"}
Skills: ${skills || "-"}
Summary: ${(resume.summary || "").slice(0, 600) || "-"}

Rules:
- "queries": exactly 5 short job titles people actually search for (2-4 words each), best first. ${wants ? "Match what the candidate wants (role type, direction, career change) while staying realistic for their experience." : "Start with their current title, then close variants, then at most one realistic step up."} No company names, no seniority higher than one step above their current level.
- "seniorities": 1-2 of junior, mid, senior, lead, manager that fit the roles they should target.
- "favorite_tech": up to 8 of their strongest tools/skills, taken from the skills list.

Return only JSON.`;
}

export const SUGGESTION_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    queries: { type: "array", items: { type: "string" } },
    seniorities: { type: "array", items: { type: "string", enum: [...SENIORITIES] } },
    favorite_tech: { type: "array", items: { type: "string" } },
  },
  required: ["queries", "seniorities", "favorite_tech"],
  additionalProperties: false,
};

function parseJsonObject(text: string): unknown {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

export type SuggestionLLM = (options: {
  prompt: string;
  systemPrompt?: string;
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
  reasoningEffort?: "low";
  maxTokens?: number;
  timeoutMs?: number;
}) => Promise<string>;

/** AI suggestions with rules fallback. Never throws. */
export async function suggestSearchesFromResume(
  resume: ResumeLike,
  llm: SuggestionLLM,
  intent = ""
): Promise<SearchSuggestions> {
  const fallback = buildRuleSuggestions(resume);
  try {
    const raw = await llm({
      prompt: buildSuggestionPrompt(resume, intent),
      systemPrompt: "You help job seekers pick realistic job-title searches. Output strict, valid JSON.",
      jsonMode: true,
      jsonSchema: SUGGESTION_JSON_SCHEMA,
      reasoningEffort: "low",
      maxTokens: 1024,
      timeoutMs: 60000,
    });
    return normalizeSuggestions(parseJsonObject(raw), fallback);
  } catch (err) {
    console.warn("[setup] Search suggestions fell back to resume rules:", (err as Error)?.message);
    return fallback;
  }
}
