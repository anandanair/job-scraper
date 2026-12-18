/**
 * One AI request: label the numbered resume lines. The AI never rewrites the resume;
 * it returns line numbers plus a few short copied fields (title, company, dates).
 */
import { callLLM } from "@/lib/llm/gateway";
import { MAP_SECTION_KINDS } from "./types";

const ENTRY_SCHEMA = {
  type: "object",
  properties: {
    header_start: { type: "integer" },
    header_end: { type: "integer" },
    title: { type: "string" },
    subtitle: { type: "string" },
    location: { type: "string" },
    dates: { type: "string" },
    body_start: { type: "integer" },
    body_end: { type: "integer" },
  },
  required: ["header_start", "header_end", "title", "subtitle", "location", "dates", "body_start", "body_end"],
  additionalProperties: false,
};

export const RESUME_MAP_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    name_line: { type: "integer" },
    headline_line: { type: "integer" },
    contact_lines: { type: "array", items: { type: "integer" } },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: [...MAP_SECTION_KINDS] },
          heading_line: { type: "integer" },
          heading: { type: "string" },
          layout: { type: "string", enum: ["entries", "tags", "text"] },
          start: { type: "integer" },
          end: { type: "integer" },
          entries: { type: "array", items: ENTRY_SCHEMA },
        },
        required: ["kind", "heading_line", "heading", "layout", "start", "end", "entries"],
        additionalProperties: false,
      },
    },
  },
  required: ["name_line", "headline_line", "contact_lines", "sections"],
  additionalProperties: false,
};

const SYSTEM_PROMPT =
  "You label the structure of a resume. You never rewrite, summarize or invent text. Output strict JSON only.";

export function buildMapPrompt(aiView: string): string {
  return `Below is a resume, one numbered line per row ("L12 ..."). Long lines are cut short with "…". Lines starting with "#" look like headings. Contact details are hidden as tokens like [EMAIL_1], [PHONE_1], [LINK_1].

Return a map of where everything is, using line numbers. Use 0 for "none".

- name_line: the person's name. headline_line: a job-title line right under the name, if any.
- contact_lines: lines that are only contact details (email, phone, links, city).
- sections, in the order they appear. For each: kind, heading_line, heading (copied exactly as written), start and end (inclusive, from the heading to the section's last line).
  kind is one of: summary, experience, education, projects, skills, certifications, languages, custom.
  Use "custom" for anything else (publications, awards, volunteering, interests...) and set layout:
  "entries" (items with a title/date and details), "tags" (a short list of labels) or "text" (a paragraph). For non-custom sections set layout to "entries".
- entries (for experience, education, projects, certifications and custom "entries"): one per item.
  header_start/header_end: the line(s) holding the item's title, organization and dates.
  body_start/body_end: its bullet or description lines (0 if none).
  title/subtitle/location/dates: copy the exact words from the header lines. Never reword.
    experience: title = job title, subtitle = company
    education: title = degree (with field), subtitle = school
    projects: title = project name, subtitle = role
    certifications: title = certificate, subtitle = issuer, dates = year
- Summary, skills and languages sections have no entries.
- Every line should belong to something. Don't skip lines inside a section.

Resume lines:
${aiView}`;
}

/** Asks the AI for the line map. Throws a plain error if the answer isn't usable JSON. */
export async function requestResumeMap(aiView: string): Promise<unknown> {
  const raw = await callLLM(
    {
      prompt: buildMapPrompt(aiView),
      systemPrompt: SYSTEM_PROMPT,
      jsonMode: true,
      jsonSchema: RESUME_MAP_SCHEMA,
      // Medium reasoning for accuracy. No temperature: thinking models keep their default (1).
      reasoningEffort: "medium",
      maxTokens: 6000,
      timeoutMs: 120000,
    },
    2
  );
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("The AI didn't return a resume map. Please try again.");
  try {
    return JSON.parse(match[0]);
  } catch {
    throw new Error("The AI's resume map was incomplete. Please try again.");
  }
}
