import { CustomSection, CustomSectionLayout, Resume } from "@/types";
import { readPdfLines } from "./resume-reader/pdfLines";
import { buildAiView, prepareLines } from "./resume-reader/prepare";
import { requestResumeMap } from "./resume-reader/map";
import { assembleResume, sanitizeMap } from "./resume-reader/assemble";
import {
  createCustomSectionId,
  DEFAULT_BODY_SECTION_ORDER,
  PREDEFINED_SECTION_LABELS,
  normalizeLinksList,
} from "./resume-sections";

/**
 * Normalizes raw LLM output into strict Resume structure:
 * - List fields (languages, skills, projects, etc.) default to an empty array []
 * - Scalar fields (phone, location, summary, links, etc.) default to an empty string ""
 */
export function normalizeResumeData(raw: any): Omit<Resume, "id" | "created_at"> {
  const cleanStr = (val: unknown) => (typeof val === "string" ? val.trim() : "");
  const cleanArr = (arr: unknown) =>
    Array.isArray(arr)
      ? arr
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];

  return {
    name: cleanStr(raw.name),
    ...(cleanStr(raw.professional_title) ? { professional_title: cleanStr(raw.professional_title) } : {}),
    email: cleanStr(raw.email),
    phone: cleanStr(raw.phone),
    location: cleanStr(raw.location),
    summary: cleanStr(raw.summary),
    skills: cleanArr(raw.skills),
    languages: cleanArr(raw.languages),
    links: normalizeLinksList(raw.links),
    education: Array.isArray(raw.education)
      ? raw.education
          .map((edu: any) => ({
            degree: cleanStr(edu?.degree),
            field_of_study: cleanStr(edu?.field_of_study),
            institution: cleanStr(edu?.institution),
            start_year: cleanStr(edu?.start_year),
            end_year: cleanStr(edu?.end_year),
          }))
          .filter((edu: any) => edu.degree || edu.institution || edu.field_of_study)
      : [],
    experience: Array.isArray(raw.experience)
      ? raw.experience
          .map((exp: any) => {
            const rawBullets = cleanArr(exp?.bullets);
            const desc = cleanStr(exp?.description);
            const bullets =
              rawBullets.length > 0
                ? rawBullets
                : desc
                ? desc
                    .split("\n")
                    .map((b) => b.trim().replace(/^[•\-*]\s*/, ""))
                    .filter(Boolean)
                : [];
            return {
              job_title: cleanStr(exp?.job_title),
              company: cleanStr(exp?.company),
              location: cleanStr(exp?.location),
              start_date: cleanStr(exp?.start_date),
              end_date: cleanStr(exp?.end_date),
              technologies: cleanArr(exp?.technologies),
              bullets,
              description: bullets.length > 0 ? bullets.join("\n") : desc,
              context_notes: cleanStr(exp?.context_notes),
            };
          })
          .filter((exp: any) => exp.job_title || exp.company || exp.description || exp.bullets.length > 0)
      : [],
    projects: Array.isArray(raw.projects)
      ? raw.projects
          .map((proj: any) => {
            const rawBullets = cleanArr(proj?.bullets);
            const desc = cleanStr(proj?.description);
            const bullets =
              rawBullets.length > 0
                ? rawBullets
                : desc
                ? desc
                    .split("\n")
                    .map((b) => b.trim().replace(/^[•\-*]\s*/, ""))
                    .filter(Boolean)
                : [];
            return {
              name: cleanStr(proj?.name),
              role: cleanStr(proj?.role),
              url: cleanStr(proj?.url),
              date: cleanStr(proj?.date),
              technologies: cleanArr(proj?.technologies),
              bullets,
              description: bullets.length > 0 ? bullets.join("\n") : desc,
              context_notes: cleanStr(proj?.context_notes),
            };
          })
          .filter((proj: any) => proj.name || proj.description || proj.technologies.length > 0 || proj.bullets.length > 0)
      : [],
    certifications: Array.isArray(raw.certifications)
      ? raw.certifications
          .map((cert: any) => ({
            name: cleanStr(cert?.name),
            issuer: cleanStr(cert?.issuer),
            year: cleanStr(cert?.year),
          }))
          .filter((cert: any) => cert.name || cert.issuer)
      : [],
    ...(() => {
      const customSections: CustomSection[] = [];
      const rawCustom = Array.isArray(raw.custom_sections) ? raw.custom_sections : [];
      const usedIds = new Set<string>();

      for (const cs of rawCustom) {
        const title = cleanStr(cs?.title);
        if (!title) continue;
        const rawLayout = cleanStr(cs?.layout).toLowerCase();
        const layout: CustomSectionLayout =
          rawLayout === "tags" || rawLayout === "text" || rawLayout === "entries"
            ? (rawLayout as CustomSectionLayout)
            : Array.isArray(cs?.items) && cs.items.length > 0
            ? "tags"
            : cleanStr(cs?.content)
            ? "text"
            : "entries";

        let id = cleanStr(cs?.id);
        if (!id || usedIds.has(id)) {
          id = createCustomSectionId(title);
        }
        usedIds.add(id);

        if (layout === "tags") {
          const items = cleanArr(cs?.items);
          if (items.length === 0) continue;
          customSections.push({
            id,
            title,
            layout: "tags",
            always_include: cs?.always_include !== false,
            items,
          });
        } else if (layout === "text") {
          const content = cleanStr(cs?.content);
          if (!content) continue;
          customSections.push({
            id,
            title,
            layout: "text",
            always_include: cs?.always_include !== false,
            content,
          });
        } else {
          const entries = Array.isArray(cs?.entries)
            ? cs.entries
                .map((entry: any) => {
                  const rawBullets = cleanArr(entry?.bullets);
                  const desc = cleanStr(entry?.description);
                  const bullets =
                    rawBullets.length > 0
                      ? rawBullets
                      : desc
                      ? desc
                          .split("\n")
                          .map((b: string) => b.trim().replace(/^[•\-*]\s*/, ""))
                          .filter(Boolean)
                      : [];
                  return {
                    title: cleanStr(entry?.title),
                    subtitle: cleanStr(entry?.subtitle) || null,
                    location: cleanStr(entry?.location) || null,
                    date: cleanStr(entry?.date) || null,
                    url: cleanStr(entry?.url) || null,
                    bullets,
                    description: bullets.length > 0 ? bullets.join("\n") : desc || null,
                  };
                })
                .filter(
                  (e: any) =>
                    e.title || e.subtitle || (e.bullets && e.bullets.length > 0) || e.description
                )
            : [];
          if (entries.length === 0) continue;
          customSections.push({
            id,
            title,
            layout: "entries",
            always_include: cs?.always_include !== false,
            entries,
          });
        }
      }

      const predefinedSet = new Set<string>(DEFAULT_BODY_SECTION_ORDER);
      const customTitleToId = new Map<string, string>(
        customSections.map((cs) => [cs.title.toLowerCase(), cs.id])
      );
      const rawOrder = Array.isArray(raw.section_order) ? raw.section_order : [];
      const sectionOrder: string[] = [];
      const seenOrder = new Set<string>();

      for (const item of rawOrder) {
        if (typeof item !== "string") continue;
        const trimmed = item.trim();
        if (!trimmed) continue;
        const resolvedKey = predefinedSet.has(trimmed.toLowerCase())
          ? trimmed.toLowerCase()
          : customTitleToId.get(trimmed.toLowerCase()) ||
            (usedIds.has(trimmed) ? trimmed : "");
        if (resolvedKey && !seenOrder.has(resolvedKey)) {
          seenOrder.add(resolvedKey);
          sectionOrder.push(resolvedKey);
        }
      }
      for (const defKey of DEFAULT_BODY_SECTION_ORDER) {
        if (!seenOrder.has(defKey)) {
          seenOrder.add(defKey);
          sectionOrder.push(defKey);
        }
      }
      for (const cs of customSections) {
        if (!seenOrder.has(cs.id)) {
          seenOrder.add(cs.id);
          sectionOrder.push(cs.id);
        }
      }

      const sectionTitles: Record<string, string> = {};
      if (raw.section_titles && typeof raw.section_titles === "object") {
        for (const [k, v] of Object.entries(raw.section_titles)) {
          if (
            predefinedSet.has(k) &&
            typeof v === "string" &&
            v.trim() &&
            v.trim().toLowerCase() !== (PREDEFINED_SECTION_LABELS[k] || "").toLowerCase()
          ) {
            sectionTitles[k] = v.trim();
          }
        }
      }

      return {
        custom_sections: customSections,
        section_order: sectionOrder,
        hidden_sections: [] as string[],
        section_titles: sectionTitles,
      };
    })(),
    parsed_at: new Date().toISOString(),
    last_updated: new Date().toISOString(),
  };
}

export interface ParsedResumeResult {
  resume: Omit<Resume, "id" | "created_at">;
  /** Lines the AI didn't place; they are kept in an "Other" section. */
  unplacedCount: number;
  lineCount: number;
}

/**
 * Reads a resume PDF word for word:
 * 1. line-accurate text from the PDF (local),
 * 2. contact details masked and lines shortened (local),
 * 3. one AI request that only labels line numbers,
 * 4. code builds the resume from the original lines and restores contact details.
 */
export async function parseResumePdfDetailed(pdfBuffer: Buffer): Promise<ParsedResumeResult> {
  const pdfLines = await readPdfLines(pdfBuffer);
  if (pdfLines.length === 0) {
    throw new Error("Could not extract any readable text from the uploaded PDF.");
  }
  const { lines, vault } = prepareLines(pdfLines);
  const rawMap = await requestResumeMap(buildAiView(lines));
  const map = sanitizeMap(rawMap, lines.length);
  const { raw, unplacedCount } = assembleResume(lines, map, vault);
  return { resume: normalizeResumeData(raw), unplacedCount, lineCount: lines.length };
}

/** Same as parseResumePdfDetailed, returning only the resume. */
export async function parseResumePdf(pdfBuffer: Buffer): Promise<Omit<Resume, "id" | "created_at">> {
  return (await parseResumePdfDetailed(pdfBuffer)).resume;
}
