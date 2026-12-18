import { CustomSection, CustomSectionLayout, Resume } from "@/types";
import { callLLM } from "./llm";
import {
  createCustomSectionId,
  DEFAULT_BODY_SECTION_ORDER,
  PREDEFINED_SECTION_LABELS,
  normalizeLinksList,
} from "./resume-sections";

/**
 * Extracts visible text and embedded hyperlinks from a PDF buffer using pdfjs-dist.
 */
export async function extractTextAndLinksFromPdf(pdfBuffer: Buffer): Promise<string> {
  // Use legacy build for Node.js compatibility
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const uint8 = new Uint8Array(
    pdfBuffer.buffer,
    pdfBuffer.byteOffset,
    pdfBuffer.byteLength
  );

  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  let fullText = "";

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    
    // 1. Visible text items
    const textContent = await page.getTextContent();
    const pageStrings = textContent.items
      .map((item: any) => (item.str !== undefined ? item.str : ""))
      .filter((s: string) => s.length > 0);
    
    if (pageStrings.length > 0) {
      fullText += pageStrings.join(" ") + "\n";
    }

    // 2. Embedded hyperlink annotations (similar to pdfplumber in Python)
    try {
      const annotations = await page.getAnnotations();
      for (const annot of annotations) {
        if (annot.subtype === "Link" && annot.url) {
          fullText += `Embedded Link: ${annot.url}\n`;
        }
      }
    } catch {
      // Ignore annotation extraction failures on non-standard pages
    }
  }

  return fullText.trim();
}

/**
 * Normalizes raw LLM output into strict Resume structure:
 * - List fields (languages, skills, projects, etc.) default to an empty array []
 * - Scalar fields (phone, location, summary, links, etc.) default to an empty string ""
 */
function normalizeResumeData(raw: any): Omit<Resume, "id" | "created_at"> {
  const cleanStr = (val: unknown) => (typeof val === "string" ? val.trim() : "");
  const cleanArr = (arr: unknown) =>
    Array.isArray(arr)
      ? arr
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];

  return {
    name: cleanStr(raw.name),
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

export interface ParseResumeOptions {
  apiKeyOverride?: string;
  modelOverride?: string;
  providerOverride?: string;
}

/**
 * Parses raw resume text into structured Resume JSON using AI.
 */
export async function parseResumeWithAI(
  resumeText: string,
  options?: ParseResumeOptions
): Promise<Omit<Resume, "id" | "created_at">> {
  const prompt = `Extract and return the structured resume information from the text below. 
Only use what is explicitly stated in the text and do not infer or invent any details.

If a section or list has no items mentioned in the text (such as languages, certifications, or projects), return an empty array [].
If any scalar field is missing or not available in the text, use an empty string "".
If the resume contains additional sections that do NOT fit the standard fields (e.g. Publications, Awards & Honors, Volunteering, Patents, Talks & Conferences, Open Source, Research, Military Service, Interests), extract them into "custom_sections" choosing the best layout:
- "entries": structured items with title, subtitle/organization, location, date, url, bullets/description
- "tags": simple comma/bullet list of short labels in "items"
- "text": narrative paragraph in "content"
Also preserve the exact order of body sections as they appear in the resume in "section_order" (using standard keys "summary", "skills", "experience", "education", "projects", "certifications", "languages" and the exact "title" string for any custom section), and record any non-standard heading used for a predefined section in "section_titles" (e.g. {"skills": "Technical Expertise"}).

Return JSON adhering strictly to this structure:
{
  "name": string,
  "email": string,
  "phone": string,
  "location": string,
  "summary": string,
  "skills": string[],
  "education": [
    { "degree": string, "field_of_study": string, "institution": string, "start_year": string, "end_year": string }
  ],
  "experience": [
    { 
      "job_title": string, 
      "company": string, 
      "location": string, 
      "start_date": string, 
      "end_date": string, 
      "technologies": string[],
      "bullets": string[],
      "description": string 
    }
  ],
  "projects": [
    { 
      "name": string, 
      "role": string, 
      "url": string, 
      "date": string, 
      "technologies": string[], 
      "bullets": string[], 
      "description": string 
    }
  ],
  "certifications": [
    { "name": string, "issuer": string, "year": string }
  ],
  "languages": string[],
  "links": [
    { "label": string, "url": string }
  ],
  "custom_sections": [
    {
      "title": string,
      "layout": "entries" | "tags" | "text",
      "entries": [
        { "title": string, "subtitle": string, "location": string, "date": string, "url": string, "bullets": string[], "description": string }
      ],
      "items": string[],
      "content": string
    }
  ],
  "section_order": string[],
  "section_titles": Record<string, string>
}

Resume text:
${resumeText}
`;

  const rawJson = await callLLM({
    prompt,
    systemPrompt: "You are an expert resume parsing system. Output strict, valid JSON matching the requested schema.",
    temperature: 0.1,
    jsonMode: true,
    // Parsing is extraction, not reasoning: keep thinking low so it finishes quickly on free plans.
    reasoningEffort: "low",
    timeoutMs: 120000,
    apiKeyOverride: options?.apiKeyOverride,
    modelOverride: options?.modelOverride,
    providerOverride: options?.providerOverride,
  });

  const jsonMatch = rawJson.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error("Failed to extract valid JSON from LLM response");
  }

  const parsed = JSON.parse(jsonMatch[0]);
  return normalizeResumeData(parsed);
}

/**
 * End-to-end resume parser: takes a PDF Buffer and produces a structured Resume object.
 */
export async function parseResumePdf(
  pdfBuffer: Buffer,
  options?: ParseResumeOptions
): Promise<Omit<Resume, "id" | "created_at">> {
  const extractedText = await extractTextAndLinksFromPdf(pdfBuffer);
  if (!extractedText || extractedText.trim().length === 0) {
    throw new Error("Could not extract any readable text from the uploaded PDF.");
  }

  return await parseResumeWithAI(extractedText, options);
}
