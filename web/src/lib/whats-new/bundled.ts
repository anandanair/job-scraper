import fs from "fs";
import path from "path";
import { compareSemver, resolveRepoRoot } from "@/lib/system/releases";
import {
  cleanAutoChangelog,
  extractChangelogSection,
  listChangelogVersions,
  parseReleaseNotes,
  type ReleaseNotes,
} from "./notes";

/** The in-app history starts here; older versions link to the GitHub changelog. */
export const FIRST_WHATS_NEW_VERSION = "3.0.0";

export interface WhatsNewEntry extends ReleaseNotes {
  version: string;
  /** "curated" = hand-written release-notes file; "auto" = cleaned changelog. */
  source: "curated" | "auto";
  url: string | null;
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf-8");
  } catch {
    return null;
  }
}

function changelogDate(changelog: string, version: string): string | null {
  for (const line of changelog.split(/\r?\n/)) {
    if (/^##\s+\[/.test(line) && line.includes(`[${version}]`)) {
      const m = line.match(/(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : null;
    }
  }
  return null;
}

/**
 * Release notes shipped with this install: every version from v3.0.0 up to the
 * installed one, newest first. A hand-written release-notes/<version>.md wins;
 * otherwise the version's CHANGELOG.md section is cleaned up and used.
 */
export function loadBundledNotes(currentVersion: string): WhatsNewEntry[] {
  const root = resolveRepoRoot();
  const notesDir = path.join(root, "release-notes");
  const changelog = readText(path.join(root, "CHANGELOG.md")) || "";

  const curated = new Map<string, string>();
  try {
    for (const file of fs.readdirSync(notesDir)) {
      const m = file.match(/^v?(\d+\.\d+\.\d+)\.md$/i);
      if (!m) continue;
      const text = readText(path.join(notesDir, file));
      if (text) curated.set(m[1], text);
    }
  } catch {
    // No notes folder (e.g. very old install): fall back to the changelog only.
  }

  const versions = new Set<string>([...curated.keys(), ...listChangelogVersions(changelog)]);

  const entries: WhatsNewEntry[] = [];
  for (const version of versions) {
    if (compareSemver(version, FIRST_WHATS_NEW_VERSION) < 0) continue;
    if (compareSemver(version, currentVersion) > 0) continue;

    const text = curated.get(version);
    if (text) {
      const notes = parseReleaseNotes(text);
      entries.push({ ...notes, version, source: "curated", url: null });
      continue;
    }

    const section = extractChangelogSection(changelog, version);
    if (!section) continue;
    const notes = parseReleaseNotes(cleanAutoChangelog(section));
    if (!notes.sections.length) continue;
    entries.push({
      ...notes,
      version,
      date: changelogDate(changelog, version),
      source: "auto",
      url: null,
    });
  }

  return entries.sort((a, b) => compareSemver(b.version, a.version));
}
