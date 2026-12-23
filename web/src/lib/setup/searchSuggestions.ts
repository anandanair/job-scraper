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
  /** How the AI read the candidate, e.g. "IT application support · L2/L3 · moving to senior support". */
  readAs?: string;
  source: "ai" | "rules";
}

export type ResumeLike = Pick<Resume, "location" | "skills" | "experience" | "professional_title" | "summary"> &
  Partial<Pick<Resume, "certifications">>;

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
  // Always offer the full 5 when the AI returns fewer: top up from the resume's own titles.
  const queries =
    aiQueries.length > 0 ? uniqueTitles([...aiQueries, ...fallback.queries], MAX_SEARCH_QUERIES) : fallback.queries;
  const readAs = [toText(obj.field), toText(obj.current_level), toText(obj.direction)].filter(Boolean).join(" · ");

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
    ...(readAs && aiQueries.length > 0 ? { readAs } : {}),
    source: aiQueries.length > 0 ? "ai" : fallback.source,
  };
}

function toText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 80) : "";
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

export function buildSuggestionPrompt(resume: ResumeLike, intent = ""): string {
  const wants = intent.trim().slice(0, 600);
  return `Pick the 5 best LinkedIn job-title searches for this candidate.
${wants ? `
What the candidate says they want, in their own words. This decides the direction; the resume decides what is realistic:
"""
${wants}
"""
` : ""}
${resumeDigest(resume)}

Think it through in this order and fill the fields in this order:
1. "field": the industry and kind of work they do, from the evidence (e.g. what systems, products or customers they support). Short.
2. "current_level": their level now, from titles, years and scope (e.g. "L2/L3, ~6 years").
3. "direction": what they should search for next, combining what they want with what they can realistically get. If they ask for growth, include the next step up (senior/lead) where their experience supports it.
4. "queries": exactly 5 different job titles, best first, 2–5 words each, written the way employers in THEIR field post jobs.
   - Prefer titles that only match their field. If a common title also covers very different fields, add the qualifier their field uses (for example the domain or product type), so the search doesn't pull in unrelated jobs.
   - Mix: the closest match to what they do now, strong close variants, and step-up titles when they want growth.
   - No company names, no locations, no work-style words (remote, hybrid) and no duplicates.
5. "seniorities": 1–2 of junior, mid, senior, lead, manager they should target.
6. "favorite_tech": up to 8 of their strongest tools or skills, taken from the skills list.

Return only JSON.`;
}

export const SUGGESTION_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    field: { type: "string" },
    current_level: { type: "string" },
    direction: { type: "string" },
    queries: { type: "array", items: { type: "string" } },
    seniorities: { type: "array", items: { type: "string", enum: [...SENIORITIES] } },
    favorite_tech: { type: "array", items: { type: "string" } },
  },
  required: ["field", "current_level", "direction", "queries", "seniorities", "favorite_tech"],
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
  reasoningEffort?: "low" | "medium";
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
      reasoningEffort: "medium", // thinking models keep their default temperature
      maxTokens: 1500,
      timeoutMs: 90000,
    });
    return normalizeSuggestions(parseJsonObject(raw), fallback);
  } catch (err) {
    console.warn("[setup] Search suggestions fell back to resume rules:", (err as Error)?.message);
    return fallback;
  }
}
