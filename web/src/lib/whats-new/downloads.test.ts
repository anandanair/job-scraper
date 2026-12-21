import { describe, expect, it } from "vitest";
import { parseReleaseMarkdown } from "@/lib/system/releases";
import { installerFileNames, renderDownloadGuide, stripDownloadGuide } from "./downloads";
import { parseReleaseNotes, renderReleaseBody } from "./notes";

const NOTES = `---
version: 3.6.0
summary: Short summary.
---

### What's New

<!-- icon: target -->
- Sprint — Apply faster.

### Fixed

- Filters work again.
`;

describe("release download guide", () => {
  const guide = renderDownloadGuide("v3.6.0", "https://github.com/o/r");
  const body = `${renderReleaseBody(NOTES)}\n\n${guide}`;

  it("links each installer from the release's own tag", () => {
    const files = installerFileNames("3.6.0");
    expect(files).toEqual({
      windows: "Shortlisted-Setup-3.6.0.exe",
      macAppleChip: "Shortlisted-3.6.0-Mac-Apple-Chip.dmg",
      macIntel: "Shortlisted-3.6.0-Mac-Intel.dmg",
    });
    for (const name of Object.values(files)) {
      expect(guide).toContain(`(https://github.com/o/r/releases/download/v3.6.0/${name})`);
    }
  });

  // Installed versions from before the guide existed parse the body without stripping it:
  // they read only headings and bullets and drop sections with no bullets.
  it("has no bullet lines, so older apps show nothing from it", () => {
    const bullets = guide.split("\n").filter((l) => /^[-*•]\s+/.test(l.trim()));
    expect(bullets).toEqual([]);
  });

  it("is left out of What's New and the update notes", () => {
    expect(parseReleaseNotes(body)).toEqual(parseReleaseNotes(renderReleaseBody(NOTES)));
    expect(parseReleaseMarkdown(body)).toEqual(parseReleaseMarkdown(renderReleaseBody(NOTES)));
  });

  it("strips only the guide", () => {
    expect(stripDownloadGuide(body)).toBe(renderReleaseBody(NOTES));
    expect(stripDownloadGuide("no guide here")).toBe("no guide here");
  });
});
