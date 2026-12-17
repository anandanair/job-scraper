import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { parseReleaseMarkdown } from "@/lib/system/releases";
import {
  classifyHeading,
  cleanAutoChangelog,
  extractChangelogSection,
  listChangelogVersions,
  mergeNoteFragments,
  parseReleaseNotes,
  renderReleaseBody,
  renderReleaseTitle,
  splitFrontmatter,
  titleFromReleaseName,
} from "./notes";

const CURATED = `---
version: 3.0.0
date: 2026-12-20
title: A calmer way to apply
summary: Short summary.
---

### What's New

<!-- icon: target -->
- Daily apply sprint — Pick today's jobs and apply in three steps.
- A plain bullet without a title

### Fixed

- Filters no longer hide jobs — even the low ones.

### Before you update

- Database changes apply on their own.
`;

const CHANGELOG = `# Changelog

## [3.0.1](https://github.com/x/y/compare/v3.0.0...v3.0.1) (2026-12-21)


### Added

* **models:** refresh model catalog ([eedab26](https://github.com/x/y/commit/eedab26cefed))


### Fixed

* **models:** retire old model and route it to 1214 ([a03e8d6](https://github.com/x/y/commit/a03e8d6))
* **models:** retire old model and route it to 1214 ([31eec77](https://github.com/x/y/commit/31eec77))

## [3.0.0] — 2026-12-20

### Fixed

- Something
`;

describe("splitFrontmatter", () => {
  it("reads key/value pairs and returns the rest as body", () => {
    const { data, body } = splitFrontmatter(CURATED);
    expect(data).toMatchObject({ version: "3.0.0", title: "A calmer way to apply" });
    expect(body.startsWith("\n### What's New") || body.startsWith("### What's New")).toBe(true);
  });

  it("returns the whole text when there is no header", () => {
    expect(splitFrontmatter("### Fixed\n- a").data).toEqual({});
  });
});

describe("classifyHeading", () => {
  it.each([
    ["What's New", "new"],
    ["Added", "new"],
    ["Improved", "improved"],
    ["Fixed", "fixed"],
    ["Before you update", "notes"],
    ["Database Migrations", "notes"],
    ["Security", "other"],
  ])("%s -> %s", (heading, kind) => {
    expect(classifyHeading(heading)).toBe(kind);
  });
});

describe("parseReleaseNotes", () => {
  const notes = parseReleaseNotes(CURATED);

  it("reads the header", () => {
    expect(notes).toMatchObject({
      version: "3.0.0",
      date: "2026-12-20",
      title: "A calmer way to apply",
      summary: "Short summary.",
    });
  });

  it("turns titled bullets in What's New into cards with icons", () => {
    const fresh = notes.sections.find((s) => s.kind === "new")!;
    expect(fresh.cards).toEqual([
      { title: "Daily apply sprint", body: "Pick today's jobs and apply in three steps.", icon: "target" },
    ]);
    expect(fresh.items).toEqual(["A plain bullet without a title"]);
  });

  it("keeps Fixed bullets as plain items even with a dash", () => {
    const fixed = notes.sections.find((s) => s.kind === "fixed")!;
    expect(fixed.cards).toEqual([]);
    expect(fixed.items).toEqual(["Filters no longer hide jobs — even the low ones."]);
  });

  it("skips version headings and empty sections", () => {
    const parsed = parseReleaseNotes("## [3.0.1] (2026-12-21)\n\n### Fixed\n\n- a\n\n### Docs\n");
    expect(parsed.sections.map((s) => s.heading)).toEqual(["Fixed"]);
  });
});

describe("changelog helpers", () => {
  it("lists versions and extracts one section", () => {
    expect(listChangelogVersions(CHANGELOG)).toEqual(["3.0.1", "3.0.0"]);
    const section = extractChangelogSection(CHANGELOG, "3.0.1")!;
    expect(section).toContain("### Added");
    expect(section).not.toContain("3.0.0]");
    expect(extractChangelogSection(CHANGELOG, "9.9.9")).toBeNull();
  });

  it("cleans scopes, commit links and duplicates, and renames Added", () => {
    const cleaned = cleanAutoChangelog(extractChangelogSection(CHANGELOG, "3.0.1")!);
    expect(cleaned).toBe(
      "### What's New\n\n- Refresh model catalog\n\n### Fixed\n\n- Retire old model and route it to 1214"
    );
  });
});

describe("release body and title", () => {
  it("puts the summary first and drops the header", () => {
    const body = renderReleaseBody(CURATED);
    expect(body.startsWith("Short summary.\n\n### What's New")).toBe(true);
    expect(body).not.toContain("version: 3.0.0");
  });

  it("round-trips the title through the release name", () => {
    const name = renderReleaseTitle("3.0.0", CURATED);
    expect(name).toBe("JobTrack v3.0.0 · A calmer way to apply");
    expect(titleFromReleaseName(name)).toBe("A calmer way to apply");
    expect(renderReleaseTitle("v3.0.1", null)).toBe("JobTrack v3.0.1");
    expect(titleFromReleaseName("JobTrack v3.0.1")).toBeNull();
  });

  it("parses a published body the same way as the file", () => {
    const fromBody = parseReleaseNotes(renderReleaseBody(CURATED));
    expect(fromBody.summary).toBe("Short summary.");
    expect(fromBody.sections.map((s) => s.kind)).toEqual(["new", "fixed", "notes"]);
  });
});

describe("compatibility with the v2.x in-app parser", () => {
  it("shows Added sections as highlights", () => {
    expect(parseReleaseMarkdown("### Added\n\n* new thing").highlights).toEqual(["new thing"]);
  });

  it("shows every v3.0.0 card and fix to users still on v2.x", () => {
    const fragment = fs.readFileSync(
      path.resolve(__dirname, "../../../../release-notes/next/feat-daily-apply-sprint.md"),
      "utf-8"
    );
    const file = mergeNoteFragments([{ name: "a.md", text: fragment }], {
      version: "3.0.0",
      date: "2026-12-20",
    });
    const old = parseReleaseMarkdown(renderReleaseBody(file));
    const v3 = parseReleaseNotes(file);
    const newCards = v3.sections.find((s) => s.kind === "new")!.cards.length;
    expect(old.highlights.length).toBeGreaterThanOrEqual(newCards);
    expect(old.fixes.length).toBeGreaterThan(0);
    expect(old.highlights.some((h) => h.includes("<!--"))).toBe(false);
  });
});

describe("mergeNoteFragments", () => {
  const fixOnly = { name: "fix-filters.md", text: "### Fixed\n\n- Filters work again." };
  const feature = {
    name: "feat-sprint.md",
    text: "---\ntitle: Sprint\nsummary: Big one.\n---\n\n### What's New\n\n<!-- icon: target -->\n- Sprint — Apply faster.\n\n### Bug fixes\n\n- Streaks count right.",
  };
  const lead = { name: "z-lead.md", text: "---\nlead: true\ntitle: Lead title\n---\n\n### Improved\n\n- Faster — Pages load quicker." };

  it("combines sections in a fixed order and keeps icons", () => {
    const merged = mergeNoteFragments([fixOnly, feature], { version: "3.1.0", date: "2027-01-01" });
    const notes = parseReleaseNotes(merged);
    expect(notes).toMatchObject({ version: "3.1.0", date: "2027-01-01", title: "Sprint", summary: "Big one." });
    expect(notes.sections.map((s) => s.kind)).toEqual(["new", "fixed"]);
    expect(notes.sections[0].cards[0]).toEqual({ title: "Sprint", body: "Apply faster.", icon: "target" });
    expect(notes.sections[1].items).toEqual(["Streaks count right.", "Filters work again."]);
  });

  it("prefers the fragment marked lead for the headline", () => {
    const merged = mergeNoteFragments([feature, lead], { version: "3.1.0", date: "2027-01-01" });
    expect(parseReleaseNotes(merged).title).toBe("Lead title");
  });

  it("has no title when no fragment gives one", () => {
    const merged = mergeNoteFragments([fixOnly], { version: "3.0.1", date: "2027-01-01" });
    expect(parseReleaseNotes(merged).title).toBeNull();
    expect(renderReleaseTitle("3.0.1", merged)).toBe("JobTrack v3.0.1");
  });
});
