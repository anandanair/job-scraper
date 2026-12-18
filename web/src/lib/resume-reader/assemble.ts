/**
 * Builds the resume from the AI's line map using the user's exact text (no AI).
 * The output is the raw shape `normalizeResumeData` (resumeParser.ts) accepts.
 */
import type { PreparedLine, MaskVault } from "./prepare";
import { unmaskText, vaultValues } from "./prepare";
import { MAP_SECTION_KINDS, type MapEntry, type MapLayout, type MapSection, type ResumeMap } from "./types";

const BULLET_MARKER = /^(?:[•·▪◦‣●■➢➤►*\-–—]|\d{1,2}[.)])\s+/;
const TOKEN = /\[(?:EMAIL|PHONE|LINK|ADDRESS)_\d+\]/g;

export interface AssembleResult {
  raw: Record<string, unknown>;
  unplacedCount: number;
}

/* ------------------------------------------------------------------ */
/* Map validation                                                      */
/* ------------------------------------------------------------------ */

const toInt = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : 0;
};
const toStr = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Clamps line numbers, orders sections and removes overlaps. Never throws. */
export function sanitizeMap(raw: unknown, lineCount: number): ResumeMap {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const inRange = (n: number) => (n >= 1 && n <= lineCount ? n : 0);

  const sections: MapSection[] = (Array.isArray(obj.sections) ? obj.sections : [])
    .map((s: any): MapSection | null => {
      const kind = MAP_SECTION_KINDS.includes(s?.kind) ? (s.kind as MapSection["kind"]) : "custom";
      let start = Math.max(1, toInt(s?.start));
      const end = Math.min(lineCount, toInt(s?.end));
      const heading_line = inRange(toInt(s?.heading_line));
      if (heading_line && heading_line < start) start = heading_line;
      if (end < start) return null;
      const layout: MapLayout = ["entries", "tags", "text"].includes(s?.layout) ? s.layout : "entries";
      const entries: MapEntry[] = (Array.isArray(s?.entries) ? s.entries : [])
        .map((e: any): MapEntry | null => {
          const clamp = (n: number) => (n >= start && n <= end ? n : 0);
          let hs = clamp(toInt(e?.header_start));
          let he = clamp(toInt(e?.header_end)) || hs;
          if (hs && he < hs) [hs, he] = [he, hs];
          let bs = clamp(toInt(e?.body_start));
          let be = clamp(toInt(e?.body_end)) || bs;
          if (bs && be < bs) [bs, be] = [be, bs];
          if (!hs && !bs) return null;
          return {
            header_start: hs,
            header_end: he,
            title: toStr(e?.title),
            subtitle: toStr(e?.subtitle),
            location: toStr(e?.location),
            dates: toStr(e?.dates),
            body_start: bs,
            body_end: be,
          };
        })
        .filter((e: MapEntry | null): e is MapEntry => e !== null)
        .sort((a: MapEntry, b: MapEntry) => (a.header_start || a.body_start) - (b.header_start || b.body_start));
      return { kind, heading_line, heading: toStr(s?.heading), layout, start, end, entries };
    })
    .filter((s): s is MapSection => s !== null)
    .sort((a, b) => a.start - b.start);

  // Remove overlaps: a later section starts after the previous one ends.
  let lastEnd = 0;
  const clean: MapSection[] = [];
  for (const s of sections) {
    const start = Math.max(s.start, lastEnd + 1);
    if (start > s.end) continue;
    clean.push({ ...s, start, heading_line: s.heading_line >= start ? s.heading_line : 0 });
    lastEnd = s.end;
  }

  return {
    name_line: inRange(toInt(obj.name_line)),
    headline_line: inRange(toInt(obj.headline_line)),
    contact_lines: (Array.isArray(obj.contact_lines) ? obj.contact_lines : []).map(toInt).filter(inRange),
    sections: clean,
  };
}

/* ------------------------------------------------------------------ */
/* Exact-text helpers                                                  */
/* ------------------------------------------------------------------ */

function range(a: number, b: number): number[] {
  if (!a || !b || b < a) return [];
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** Splits body lines into bullets; unmarked lines continue the previous bullet (wrapped text). */
export function linesToBullets(texts: string[]): string[] {
  const lines = texts.map((t) => t.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const hasMarkers = lines.some((l) => BULLET_MARKER.test(l));
  const bullets: string[] = [];
  for (const line of lines) {
    if (hasMarkers) {
      if (BULLET_MARKER.test(line) || bullets.length === 0) bullets.push(line.replace(BULLET_MARKER, ""));
      else bullets[bullets.length - 1] += ` ${line}`;
    } else {
      // No markers: a new item starts after a line that ends a sentence.
      const prev = bullets[bullets.length - 1];
      if (prev === undefined || /[.!?:]$/.test(prev)) bullets.push(line);
      else bullets[bullets.length - 1] = `${prev} ${line}`;
    }
  }
  return bullets.map((b) => b.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/**
 * Returns `value` exactly as it appears in `source` (original casing), the closest
 * matching run of words from `source`, or "" — never text that isn't in the PDF.
 */
export function verbatim(value: string, source: string): string {
  const v = value.trim();
  if (!v || !source) return "";
  const idx = source.toLowerCase().indexOf(v.toLowerCase());
  if (idx >= 0) return source.slice(idx, idx + v.length).trim();

  const want = words(v);
  if (want.length === 0) return "";
  const tokens = Array.from(source.matchAll(/[\p{L}\p{N}][\p{L}\p{N}&+.#'’/-]*/gu));
  let best: { score: number; from: number; to: number } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i; j < Math.min(tokens.length, i + want.length + 2); j++) {
      const windowWords = tokens.slice(i, j + 1).map((t) => t[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
      const hits = want.filter((w) => windowWords.includes(w)).length;
      const score = hits / Math.max(want.length, windowWords.length);
      if (!best || score > best.score) {
        const from = tokens[i].index ?? 0;
        best = { score, from, to: (tokens[j].index ?? 0) + tokens[j][0].length };
      }
    }
  }
  return best && best.score >= 0.6 ? source.slice(best.from, best.to).trim() : "";
}

export function splitDates(dates: string): { start: string; end: string } {
  const d = dates.trim();
  if (!d) return { start: "", end: "" };
  const parts = d.split(/\s+(?:–|—|-|to|until)\s+|\s*[–—]\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { start: parts[0], end: parts.slice(1).join(" ") };
  return { start: d, end: "" };
}

/** Splits list lines (skills, languages, tags) on common separators and drops "Category:" labels. */
export function splitList(texts: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of texts) {
    let line = raw.replace(BULLET_MARKER, "").trim();
    const label = line.match(/^([^:,|•;]{1,30}):\s*(.+)$/);
    if (label) line = label[2];
    for (const piece of line.split(/\s*(?:,|•|\||;|·|▪)\s*/)) {
      const item = piece.trim().replace(/\.$/, "");
      if (!item || seen.has(item.toLowerCase())) continue;
      seen.add(item.toLowerCase());
      out.push(item);
    }
  }
  return out;
}

function linkLabel(url: string): string {
  const u = url.toLowerCase();
  if (u.includes("linkedin")) return "LinkedIn";
  if (u.includes("github")) return "GitHub";
  if (u.includes("gitlab")) return "GitLab";
  if (u.includes("behance")) return "Behance";
  if (u.includes("dribbble")) return "Dribbble";
  if (u.includes("medium.com")) return "Medium";
  return "Website";
}

/* ------------------------------------------------------------------ */
/* Assembly                                                            */
/* ------------------------------------------------------------------ */

export function assembleResume(lines: PreparedLine[], map: ResumeMap, vault: MaskVault): AssembleResult {
  const byN = new Map(lines.map((l) => [l.n, l]));
  const text = (n: number) => byN.get(n)?.text ?? "";
  const texts = (ns: number[]) => ns.map(text).filter(Boolean);
  const covered = new Set<number>();
  const cover = (ns: number[]) => ns.forEach((n) => covered.add(n));
  const usedUrls = new Set<string>();

  const unmask = (s: string) => unmaskText(s, vault);
  const field = (value: string, headerLines: number[]) => verbatim(unmask(value), texts(headerLines).join("   "));

  const urlForLines = (ns: number[]): string => {
    for (const n of ns) {
      const line = byN.get(n);
      const tokenUrl = (line?.masked.match(TOKEN) || [])
        .filter((t) => t.startsWith("[LINK_"))
        .map((t) => vault.values.get(t))
        .find(Boolean);
      const url = tokenUrl || line?.links[0];
      if (url) {
        usedUrls.add(url);
        return url;
      }
    }
    return "";
  };

  const name = map.name_line ? text(map.name_line).replace(TOKEN, "").trim() : "";
  const headline = map.headline_line ? text(map.headline_line) : "";
  cover([map.name_line, map.headline_line, ...map.contact_lines].filter(Boolean));

  const experience: Record<string, unknown>[] = [];
  const education: Record<string, unknown>[] = [];
  const projects: Record<string, unknown>[] = [];
  const certifications: Record<string, unknown>[] = [];
  const customSections: Record<string, unknown>[] = [];
  let summary = "";
  const skills: string[] = [];
  const languages: string[] = [];
  const sectionOrder: string[] = [];
  const sectionTitles: Record<string, string> = {};

  for (const section of map.sections) {
    const all = range(section.start, section.end);
    const bodyLines = all.filter((n) => n !== section.heading_line);
    if (section.heading_line) cover([section.heading_line]);
    // Sections made of entries only claim the lines their entries use; anything else
    // falls through to "Other" instead of silently disappearing.
    const entryBased =
      section.kind === "experience" ||
      section.kind === "projects" ||
      section.kind === "education" ||
      (section.kind === "certifications" && section.entries.length > 0) ||
      (section.kind === "custom" && section.layout === "entries" && section.entries.length > 0);
    if (!entryBased) cover(bodyLines);
    const headingText = section.heading_line ? text(section.heading_line) : section.heading;

    const entryParts = (e: MapEntry, useBody = true) => {
      const header = range(e.header_start, e.header_end);
      const body = range(e.body_start, e.body_end).filter((n) => !header.includes(n));
      cover(header);
      if (useBody) cover(body);
      return { header, body, bullets: useBody ? linesToBullets(texts(body)) : [] };
    };

    if (section.kind === "custom") {
      const title = headingText || "More";
      sectionOrder.push(title);
      if (section.layout === "tags") {
        customSections.push({ title, layout: "tags", items: splitList(texts(bodyLines)) });
      } else if (section.layout === "text" || section.entries.length === 0) {
        customSections.push({ title, layout: "text", content: texts(bodyLines).join("\n") });
      } else {
        customSections.push({
          title,
          layout: "entries",
          entries: section.entries.map((e) => {
            const { header, bullets } = entryParts(e);
            return {
              title: field(e.title, header) || (header.length ? text(header[0]) : ""),
              subtitle: field(e.subtitle, header),
              location: field(e.location, header),
              date: field(e.dates, header),
              url: urlForLines(header),
              bullets,
            };
          }),
        });
      }
      continue;
    }

    if (!sectionOrder.includes(section.kind)) sectionOrder.push(section.kind);
    if (headingText) sectionTitles[section.kind] = headingText;

    switch (section.kind) {
      case "summary":
        summary = [summary, texts(bodyLines).join(" ")].filter(Boolean).join("\n");
        break;
      case "skills":
        skills.push(...splitList(texts(bodyLines)).filter((s) => !skills.includes(s)));
        break;
      case "languages":
        languages.push(...splitList(texts(bodyLines)).filter((s) => !languages.includes(s)));
        break;
      case "experience":
        for (const e of section.entries) {
          const { header, bullets } = entryParts(e);
          const { start, end } = splitDates(field(e.dates, header));
          experience.push({
            job_title: field(e.title, header),
            company: field(e.subtitle, header),
            location: field(e.location, header),
            start_date: start,
            end_date: end,
            technologies: [],
            bullets,
            description: "",
          });
        }
        break;
      case "projects":
        for (const e of section.entries) {
          const { header, bullets } = entryParts(e);
          projects.push({
            name: field(e.title, header) || (header.length ? text(header[0]) : ""),
            role: field(e.subtitle, header),
            url: urlForLines([...header, ...range(e.body_start, e.body_end)]),
            date: field(e.dates, header),
            technologies: [],
            bullets,
            description: "",
          });
        }
        break;
      case "education":
        for (const e of section.entries) {
          // Education has no bullets: extra lines (GPA, honours) are left for "Other".
          const { header } = entryParts(e, false);
          const { start, end } = splitDates(field(e.dates, header));
          education.push({
            degree: field(e.title, header),
            field_of_study: "",
            institution: field(e.subtitle, header),
            start_year: end ? start : "",
            end_year: end || start,
          });
        }
        break;
      case "certifications":
        if (section.entries.length === 0) {
          for (const item of linesToBullets(texts(bodyLines))) certifications.push({ name: item, issuer: "", year: "" });
        }
        for (const e of section.entries) {
          const { header } = entryParts(e, false);
          certifications.push({
            name: field(e.title, header) || (header.length ? text(header[0]) : ""),
            issuer: field(e.subtitle, header),
            year: field(e.dates, header),
          });
        }
        break;
    }
  }

  // Contact details come straight from the vault (never from AI text).
  const email = vaultValues(vault, "EMAIL")[0] ?? "";
  const phone = vaultValues(vault, "PHONE")[0] ?? "";
  const links = vaultValues(vault, "LINK")
    .filter((url) => !usedUrls.has(url) && !/^mailto:/i.test(url))
    .map((url) => ({ label: linkLabel(url), url }));
  const location = (() => {
    for (const n of map.contact_lines) {
      const rest = (byN.get(n)?.masked ?? "")
        .split(/\s*(?:\||•|·|,(?=\s*\[)|\s{3,})\s*/)
        .map((p) => p.replace(TOKEN, "").replace(/^[,;:\s-]+|[,;:\s-]+$/g, "").trim())
        .filter((p) => p && /[A-Za-z]/.test(p) && p.length <= 60);
      if (rest.length) return rest[0];
    }
    return "";
  })();

  // Lines no section covers are kept, never dropped.
  const leftovers = lines.filter((l) => !covered.has(l.n));
  if (leftovers.length > 0) {
    customSections.push({ title: "Other", layout: "text", content: leftovers.map((l) => l.text).join("\n") });
    sectionOrder.push("Other");
  }

  return {
    raw: {
      name,
      professional_title: headline,
      email,
      phone,
      location,
      summary,
      skills,
      languages,
      links,
      education,
      experience,
      projects,
      certifications,
      custom_sections: customSections,
      section_order: sectionOrder,
      section_titles: sectionTitles,
    },
    unplacedCount: leftovers.length,
  };
}
