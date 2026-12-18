/**
 * Line-accurate text from a resume PDF (no AI).
 *
 * pdf.js returns loose text runs with positions; this rebuilds visual lines so the
 * AI can label them by number and code can copy the user's exact words back.
 */

export interface PdfTextRun {
  str: string;
  /** pdf.js transform matrix: [a, b, c, d, x, y]; y grows upward. */
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

export interface PdfLink {
  url: string;
  /** [x1, y1, x2, y2] in PDF units. */
  rect: number[];
}

export interface PdfLine {
  page: number;
  text: string;
  /** Approximate font size of the line (largest run). */
  fontSize: number;
  /** Baseline y (PDF units, page-local). */
  y: number;
  /** URLs of link annotations that overlap this line. */
  links: string[];
}

const BULLET_GLYPHS = /^[•·▪◦‣●■□➢➤►\u2022\u25CF\u25AA\u25E6\u2023\u2043]$/;

function runFontSize(run: PdfTextRun): number {
  const fromMatrix = Math.hypot(run.transform[2] ?? 0, run.transform[3] ?? 0);
  return fromMatrix || run.height || 10;
}

/**
 * Groups one page's text runs into visual lines (top to bottom, left to right).
 * Runs whose baselines are within ~half a font height share a line.
 */
export function groupRunsIntoLines(runs: PdfTextRun[], page: number, links: PdfLink[] = []): PdfLine[] {
  const cleaned = runs.filter((r) => typeof r.str === "string" && r.str.length > 0 && Array.isArray(r.transform));
  if (cleaned.length === 0) return [];

  const sorted = [...cleaned].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);

  const groups: { y: number; size: number; runs: PdfTextRun[] }[] = [];
  for (const run of sorted) {
    const y = run.transform[5];
    const size = runFontSize(run);
    const group = groups.find((g) => Math.abs(g.y - y) <= Math.max(2, 0.5 * Math.min(g.size, size)));
    if (group) {
      group.runs.push(run);
      group.size = Math.max(group.size, size);
    } else {
      groups.push({ y, size, runs: [run] });
    }
  }
  groups.sort((a, b) => b.y - a.y);

  return groups
    .map((g) => {
      const ordered = g.runs.sort((a, b) => a.transform[4] - b.transform[4]);
      let text = "";
      let prevEnd: number | null = null;
      for (const run of ordered) {
        const x = run.transform[4];
        const piece = run.str;
        if (text.length > 0 && prevEnd !== null) {
          const gap = x - prevEnd;
          const needsSpace =
            gap > runFontSize(run) * 0.15 && !/\s$/.test(text) && !/^\s/.test(piece);
          // Wide gaps (e.g. title on the left, dates on the right) become a clear separator.
          if (gap > runFontSize(run) * 2.5 && !/\s$/.test(text)) text += "   ";
          else if (needsSpace) text += " ";
        }
        text += piece;
        prevEnd = x + (run.width || 0);
      }
      text = text.replace(/\s+$/g, "").replace(/^\s+/g, "");
      // A lone bullet glyph followed by text keeps one space after it.
      text = text.replace(/^([•·▪◦‣●■➢➤►])\s*/, "$1 ").trim();

      const top = g.y + g.size;
      const bottom = g.y - g.size * 0.3;
      const lineLinks = links
        .filter((l) => {
          const [, y1, , y2] = l.rect;
          const lo = Math.min(y1, y2);
          const hi = Math.max(y1, y2);
          return hi >= bottom && lo <= top;
        })
        .map((l) => l.url);

      return { page, text, fontSize: g.size, y: g.y, links: Array.from(new Set(lineLinks)) };
    })
    .filter((l) => l.text.length > 0 && !BULLET_GLYPHS.test(l.text));
}

const PAGE_NUMBER = /^(page\s*)?\d{1,3}(\s*(of|\/)\s*\d{1,3})?$/i;

/**
 * Removes page numbers and running headers/footers (same text near the same height on 2+ pages).
 */
export function dropPageNoise(lines: PdfLine[]): PdfLine[] {
  const pages = new Set(lines.map((l) => l.page));
  const repeatKey = (l: PdfLine) => `${l.text.toLowerCase().replace(/\d+/g, "#")}@${Math.round(l.y / 10)}`;
  const counts = new Map<string, Set<number>>();
  if (pages.size >= 2) {
    for (const l of lines) {
      const key = repeatKey(l);
      if (!counts.has(key)) counts.set(key, new Set());
      counts.get(key)!.add(l.page);
    }
  }
  // The top of page 1 (name, contact line) is never treated as a running header.
  const firstPage = Math.min(...Array.from(pages));
  const protectedLines = new Set(lines.filter((l) => l.page === firstPage).slice(0, 2));
  return lines.filter((l) => {
    if (PAGE_NUMBER.test(l.text.trim())) return false;
    if (protectedLines.has(l)) return true;
    if (pages.size >= 2 && (counts.get(repeatKey(l))?.size ?? 0) >= 2 && l.text.length < 120) return false;
    return true;
  });
}

/** Reads a PDF into clean visual lines with attached link URLs. */
export async function readPdfLines(pdfBuffer: Buffer): Promise<PdfLine[]> {
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(pdfBuffer.buffer, pdfBuffer.byteOffset, pdfBuffer.byteLength);
  const pdfDoc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;

  const all: PdfLine[] = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const runs = (content.items as unknown[]).filter(
      (item): item is PdfTextRun => typeof (item as PdfTextRun)?.str === "string"
    );

    let links: PdfLink[] = [];
    try {
      const annotations = await page.getAnnotations();
      links = annotations
        .filter((a: { subtype?: string; url?: string; rect?: number[] }) => a.subtype === "Link" && a.url && a.rect)
        .map((a: { url: string; rect: number[] }) => ({ url: a.url, rect: a.rect }));
    } catch {
      // Non-standard annotations: links simply won't be attached.
    }

    all.push(...groupRunsIntoLines(runs, pageNum, links));
  }
  return dropPageNoise(all);
}
