import { describe, expect, it } from "vitest";
import { assembleResume, linesToBullets, sanitizeMap, splitDates, splitList, verbatim } from "./assemble";
import { prepareLines } from "./prepare";
import type { PdfLine } from "./pdfLines";
import { normalizeResumeData } from "../resumeParser";

const L = (text: string, links: string[] = []): PdfLine => ({ page: 1, text, fontSize: 10, y: 0, links });

const SAMPLE = [
  L("Jane Doe"), //                                                   1
  L("Senior Systems Analyst"), //                                     2
  L("jane@doe.com | +65 9123 4567 | linkedin.com/in/janedoe | Singapore"), // 3
  L("EXPERIENCE"), //                                                 4
  L("Senior Systems Analyst — Acme Corp, Singapore   Jan 2021 – Present"), // 5
  L("• Led the migration of 40 legacy services to a new platform,"), // 6
  L("ensuring zero downtime across three regions."), //                7
  L("• Cut incident response time by 35%."), //                       8
  L("SKILLS"), //                                                     9
  L("Languages: SQL, Python | PowerShell"), //                        10
  L("PUBLICATIONS"), //                                               11
  L("Scaling Support Teams, IEEE 2023", ["https://ieee.org/paper"]), // 12
  L("Shows a reader-facing summary of the paper."), //                13
  L("A stray footer line"), //                                        14
];

const MAP = {
  name_line: 1,
  headline_line: 2,
  contact_lines: [3],
  sections: [
    {
      kind: "experience",
      heading_line: 4,
      heading: "EXPERIENCE",
      layout: "entries",
      start: 4,
      end: 8,
      entries: [
        {
          header_start: 5,
          header_end: 5,
          title: "Senior Systems Analyst",
          subtitle: "ACME Corp", // casing differs: must come back as written in the PDF
          location: "Singapore",
          dates: "Jan 2021 – Present",
          body_start: 6,
          body_end: 8,
        },
      ],
    },
    { kind: "skills", heading_line: 9, heading: "SKILLS", layout: "entries", start: 9, end: 10, entries: [] },
    {
      kind: "custom",
      heading_line: 11,
      heading: "PUBLICATIONS",
      layout: "entries",
      start: 11,
      end: 13,
      entries: [
        { header_start: 12, header_end: 12, title: "Scaling Support Teams", subtitle: "IEEE", location: "", dates: "2023", body_start: 13, body_end: 13 },
      ],
    },
  ],
};

describe("assembleResume", () => {
  const { lines, vault } = prepareLines(SAMPLE);
  const map = sanitizeMap(MAP, lines.length);
  const { raw, unplacedCount } = assembleResume(lines, map, vault);
  const resume = normalizeResumeData(raw);

  it("copies exact text and joins wrapped bullets", () => {
    const exp = resume.experience[0];
    expect(exp.job_title).toBe("Senior Systems Analyst");
    expect(exp.company).toBe("Acme Corp");
    expect(exp.start_date).toBe("Jan 2021");
    expect(exp.end_date).toBe("Present");
    expect(exp.bullets).toEqual([
      "Led the migration of 40 legacy services to a new platform, ensuring zero downtime across three regions.",
      "Cut incident response time by 35%.",
    ]);
  });

  it("restores contact details locally and keeps name, headline and city", () => {
    expect(resume.name).toBe("Jane Doe");
    expect(resume.professional_title).toBe("Senior Systems Analyst");
    expect(resume.email).toBe("jane@doe.com");
    expect(resume.phone).toBe("+65 9123 4567");
    expect(resume.location).toBe("Singapore");
    expect((resume.links as { url: string }[]).map((l) => l.url)).toEqual(["linkedin.com/in/janedoe"]);
  });

  it("splits skills and keeps custom sections with their links", () => {
    expect(resume.skills).toEqual(["SQL", "Python", "PowerShell"]);
    const pubs = resume.custom_sections?.find((c) => c.title === "PUBLICATIONS");
    expect(pubs?.layout).toBe("entries");
    const entry = pubs && pubs.layout === "entries" ? pubs.entries?.[0] : null;
    expect(entry?.title).toBe("Scaling Support Teams");
    expect(entry?.url).toBe("https://ieee.org/paper");
  });

  it("keeps unplaced lines in Other and counts them", () => {
    expect(unplacedCount).toBe(1);
    const other = resume.custom_sections?.find((c) => c.title === "Other");
    expect(other && other.layout === "text" ? other.content : "").toBe("A stray footer line");
  });
});

describe("sanitizeMap", () => {
  it("drops out-of-range sections and clips overlaps", () => {
    const map = sanitizeMap(
      {
        name_line: 99,
        sections: [
          { kind: "skills", start: 3, end: 6, heading_line: 3, entries: [] },
          { kind: "summary", start: 5, end: 8, heading_line: 5, entries: [] },
          { kind: "weird", start: 50, end: 60, entries: [] },
        ],
      },
      10
    );
    expect(map.name_line).toBe(0);
    expect(map.sections.map((s) => [s.kind, s.start, s.end])).toEqual([
      ["skills", 3, 6],
      ["summary", 7, 8],
    ]);
  });
});

describe("helpers", () => {
  it("verbatim never returns text that isn't in the source", () => {
    expect(verbatim("acme corp", "Analyst — Acme Corp, SG")).toBe("Acme Corp");
    expect(verbatim("Acme Corporation Ltd", "Analyst — Acme Corp, SG")).toBe("");
    expect(verbatim("Systems Analyst Senior", "Senior Systems Analyst — Acme")).toBe("Senior Systems Analyst");
  });

  it("linesToBullets splits on markers or sentence ends", () => {
    expect(linesToBullets(["- One", "two", "- Three"])).toEqual(["One two", "Three"]);
    expect(linesToBullets(["Built a thing.", "Shipped it", "to users."])).toEqual(["Built a thing.", "Shipped it to users."]);
  });

  it("splitDates and splitList", () => {
    expect(splitDates("2019 - 2021")).toEqual({ start: "2019", end: "2021" });
    expect(splitDates("Mar 2020 to Present")).toEqual({ start: "Mar 2020", end: "Present" });
    expect(splitList(["• Cloud: AWS, GCP", "Docker | Kubernetes; aws"])).toEqual(["AWS", "GCP", "Docker", "Kubernetes"]);
  });
});
