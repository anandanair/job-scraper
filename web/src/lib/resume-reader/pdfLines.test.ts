import { describe, expect, it } from "vitest";
import { dropPageNoise, groupRunsIntoLines } from "./pdfLines";
import type { PdfLine, PdfTextRun } from "./pdfLines";

const textRun = (str: string, x: number, y: number, size = 10, width?: number): PdfTextRun => ({
  str,
  transform: [size, 0, 0, size, x, y],
  width: width ?? str.length * size * 0.5,
  height: size,
});

describe("groupRunsIntoLines", () => {
  it("joins runs on the same baseline and orders lines top to bottom", () => {
    const lines = groupRunsIntoLines(
      [textRun("Acme", 100, 700), textRun("Senior Analyst", 10, 701), textRun("Second line", 10, 680)],
      1
    );
    expect(lines.map((l) => l.text)).toEqual(["Senior Analyst Acme", "Second line"]);
  });

  it("separates far-apart runs with a wide gap", () => {
    const [line] = groupRunsIntoLines([textRun("Engineer", 10, 700, 10, 40), textRun("2021 – Present", 400, 700)], 1);
    expect(line.text).toBe("Engineer   2021 – Present");
  });

  it("keeps a bullet glyph attached to its text and drops lone glyphs", () => {
    const lines = groupRunsIntoLines([textRun("•", 10, 700, 10, 4), textRun("Led migration", 20, 700), textRun("•", 10, 600, 10, 4)], 1);
    expect(lines.map((l) => l.text)).toEqual(["• Led migration"]);
  });

  it("attaches overlapping link annotations to the line", () => {
    const [line] = groupRunsIntoLines([textRun("GitHub", 10, 700)], 1, [
      { url: "https://github.com/me", rect: [10, 698, 60, 711] },
      { url: "https://far.away", rect: [10, 100, 60, 112] },
    ]);
    expect(line.links).toEqual(["https://github.com/me"]);
  });
});

describe("dropPageNoise", () => {
  const line = (text: string, page: number, y: number): PdfLine => ({ text, page, y, fontSize: 10, links: [] });

  it("drops page numbers and headers repeated across pages, but keeps the top of page 1", () => {
    const kept = dropPageNoise([
      line("Jane Doe – Resume", 1, 780),
      line("Experience", 1, 700),
      line("Confidential", 1, 40),
      line("Page 1 of 2", 1, 20),
      line("Jane Doe – Resume", 2, 781),
      line("More work", 2, 700),
      line("2", 2, 20),
      line("Confidential", 2, 41),
    ]);
    expect(kept.map((l) => l.text)).toEqual(["Jane Doe – Resume", "Experience", "More work"]);
  });
});
