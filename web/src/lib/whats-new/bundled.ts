import fs from "fs";
import path from "path";
import { getRuntimeRoot } from "@/lib/paths";
import { compareSemver } from "@/lib/system/releases";
import {
  cleanAutoChangelog,
  extractChangelogSection,
  listChangelogVersions,
  mergeNoteFragments,
  parseReleaseNotes,
  type ReleaseNotes,
} from "./notes";

/** The in-app history starts here; older versions link to the GitHub changelog. */
export const FIRST_WHATS_NEW_VERSION = "3.0.0";

/** Version label used for notes fragments that aren't released yet. */
export const NEXT_VERSION = "next";

export interface WhatsNewEntry extends ReleaseNotes {
  version: string;
  /** "curated" = hand-written notes; "auto" = cleaned changelog. */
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

function readFragments(dir: string): { name: string; text: string }[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
      .map((name) => ({ name, text: readText(path.join(dir, name)) || "" }))
      .filter((f) => f.text.trim());
  } catch {
    return [];
  }
}

/**
 * Release notes shipped with this install, newest first.
 *
 * - Versions from v3.0.0 up to the installed one: release-notes/<version>.md,
 *   else the version's CHANGELOG.md section cleaned up.
 * - Fragments in release-notes/next/: in a release build they belong to the
 *   installed version (CI files them under the version right after release),
 *   so they fill in when it has no notes file yet. In development they are
 *   returned as a "next" draft instead.
 */
export function loadBundledNotes(
  currentVersion: string,
  { drafts = false }: { drafts?: boolean } = {}
): { entries: WhatsNewEntry[]; draft: WhatsNewEntry | null } {
  const root = getRuntimeRoot();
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

  const fragments = readFragments(path.join(notesDir, "next"));
  let draft: WhatsNewEntry | null = null;
  if (fragments.length) {
    const today = new Date().toISOString().slice(0, 10);
    if (drafts) {
      const merged = mergeNoteFragments(fragments, { version: NEXT_VERSION, date: today });
      draft = { ...parseReleaseNotes(merged), version: NEXT_VERSION, date: null, source: "curated", url: null };
    } else if (!curated.has(currentVersion)) {
      curated.set(
        currentVersion,
        mergeNoteFragments(fragments, {
          version: currentVersion,
          date: changelogDate(changelog, currentVersion) || today,
        })
      );
    }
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

  entries.sort((a, b) => compareSemver(b.version, a.version));
  return { entries, draft };
}
