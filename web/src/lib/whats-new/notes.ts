/**
 * Release notes format shared by the in-app What's New page and the release CI.
 *
 * A curated notes file (release-notes/<version>.md) looks like:
 *
 *   ---
 *   version: 3.0.0
 *   date: 2026-12-20
 *   title: A calmer way to apply
 *   summary: One short paragraph.
 *   ---
 *
 *   ### What's New
 *
 *   <!-- icon: target -->
 *   - Daily apply sprint — Pick today's jobs and apply in three steps.
 *
 *   ### Fixed
 *
 *   - Filters no longer hide jobs under 50%.
 *
 * In "new" and "improved" sections, a bullet written as `Title — text` becomes a
 * card; the optional `<!-- icon: name -->` line above it picks its icon. The
 * comment is hidden on GitHub, and v2.x's in-app parser (which only reads
 * headings and bullets) still shows each bullet as plain text.
 *
 * Keep this module free of Node and React imports: it also runs in CI.
 */

import { stripDownloadGuide } from "./downloads";

export type NotesSectionKind = "new" | "improved" | "fixed" | "notes" | "other";

export interface NotesCard {
  title: string;
  body: string;
  icon: string | null;
}

export interface NotesSection {
  kind: NotesSectionKind;
  heading: string;
  cards: NotesCard[];
  items: string[];
}

export interface ReleaseNotes {
  version: string | null;
  date: string | null;
  title: string | null;
  summary: string | null;
  sections: NotesSection[];
}

export interface Frontmatter {
  data: Record<string, string>;
  body: string;
}

/** Splits a `---` delimited `key: value` header from the markdown body. */
export function splitFrontmatter(markdown: string): Frontmatter {
  const text = markdown.replace(/^﻿/, "");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: text };

  const data: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);
    if (!kv) continue;
    data[kv[1].toLowerCase()] = kv[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return { data, body: text.slice(match[0].length) };
}

export function classifyHeading(heading: string): NotesSectionKind {
  const h = heading.toLowerCase();
  if (/fix|bug/.test(h)) return "fixed";
  if (/before you update|upgrade|migration|database|heads up|notes?$/.test(h)) return "notes";
  if (/improv|better|changed|polish|performance/.test(h)) return "improved";
  if (/new|added|highlight|feature/.test(h)) return "new";
  return "other";
}

const CARD_SPLIT = /\s+[—–]\s+/;
const ICON_COMMENT = /^<!--\s*icon\s*:\s*([\w-]+)\s*-->$/i;

/** Splits `Title — body` into a card; null when the bullet has no short title. */
function toCard(item: string, icon: string | null): NotesCard | null {
  const parts = item.split(CARD_SPLIT);
  if (parts.length < 2) return null;
  const title = parts[0].replace(/^\*\*(.*)\*\*$/, "$1").trim();
  const body = parts.slice(1).join(" — ").trim();
  if (!title || !body || title.length > 60) return null;
  return { title, body, icon };
}

/** Parses curated or cleaned release markdown into sections of cards and items. */
export function parseReleaseNotes(markdown: string): ReleaseNotes {
  const { data, body } = splitFrontmatter(stripDownloadGuide(markdown || ""));
  const sections: NotesSection[] = [];
  const summaryLines: string[] = [];
  let current: NotesSection | null = null;
  let pendingIcon: string | null = null;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      const text = heading[1].trim();
      // A version heading (e.g. "## [3.0.1](…) (2026-12-20)") is not a section.
      if (/^\[?v?\d+\.\d+\.\d+/.test(text)) continue;
      current = { kind: classifyHeading(text), heading: text, cards: [], items: [] };
      sections.push(current);
      pendingIcon = null;
      continue;
    }

    const icon = line.match(ICON_COMMENT);
    if (icon) {
      pendingIcon = icon[1].toLowerCase();
      continue;
    }
    if (line.startsWith("<!--")) continue;

    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet && current) {
      const item = bullet[1].trim();
      const card =
        current.kind === "new" || current.kind === "improved" ? toCard(item, pendingIcon) : null;
      if (card) current.cards.push(card);
      else if (item) current.items.push(item);
      pendingIcon = null;
      continue;
    }

    // Continuation of the previous bullet (indented wrap).
    if (current && /^\s{2,}\S/.test(rawLine)) {
      if (current.items.length) {
        current.items[current.items.length - 1] += ` ${line}`;
      } else if (current.cards.length) {
        current.cards[current.cards.length - 1].body += ` ${line}`;
      }
      continue;
    }

    if (!current) summaryLines.push(line);
  }

  return {
    version: data.version?.replace(/^v/i, "") || null,
    date: data.date || null,
    title: data.title || null,
    summary: data.summary || (summaryLines.length ? summaryLines.join(" ") : null),
    sections: sections.filter((s) => s.cards.length || s.items.length),
  };
}

/**
 * Returns the body of one version's section in CHANGELOG.md (without its
 * `## [x.y.z]` heading), or null when the version is not listed.
 */
export function extractChangelogSection(changelog: string, version: string): string | null {
  const ver = version.replace(/^v/i, "");
  const lines = changelog.split(/\r?\n/);
  const out: string[] = [];
  let capturing = false;
  for (const line of lines) {
    if (/^##\s+\[/.test(line)) {
      if (capturing) break;
      if (line.includes(`[${ver}]`)) capturing = true;
      continue;
    }
    if (capturing) out.push(line);
  }
  const body = out.join("\n").trim();
  return capturing && body ? body : null;
}

/** Lists the versions that have a section in CHANGELOG.md, newest first. */
export function listChangelogVersions(changelog: string): string[] {
  const versions: string[] = [];
  for (const line of changelog.split(/\r?\n/)) {
    const m = line.match(/^##\s+\[v?(\d+\.\d+\.\d+[^\]]*)\]/);
    if (m) versions.push(m[1]);
  }
  return versions;
}

/** Sentence-cases the first letter without touching the rest. */
function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

const SECTION_RENAMES: Record<string, string> = {
  added: "What's New",
  features: "What's New",
  changed: "Improved",
  performance: "Improved",
};

/**
 * Turns an auto-generated release-please section into user-facing markdown:
 * drops `**scope:**` prefixes and commit links, merges duplicate lines, and
 * renames "Added" to "What's New".
 */
export function cleanAutoChangelog(markdown: string): string {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of (markdown || "").split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const name = heading[2].trim();
      const renamed = SECTION_RENAMES[name.toLowerCase()] || name;
      out.push("", `### ${renamed}`, "");
      seen.clear();
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      const text = capitalize(
        bullet[1]
          .replace(/\s*\(\[[0-9a-f]{7,40}\]\([^)]*\)\)/gi, "") // ([abc1234](url))
          .replace(/\s*\(#\d+\)/g, "") // (#123)
          .replace(/^\*\*[^*]+:\*\*\s*/, "") // **scope:**
          .trim()
      );
      const key = text.toLowerCase();
      if (!text || seen.has(key)) continue;
      seen.add(key);
      out.push(`- ${text}`);
      continue;
    }

    if (line.trim()) out.push(line.trim());
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Markdown for the GitHub Release body: curated notes without the header block. */
export function renderReleaseBody(curated: string): string {
  const { data, body } = splitFrontmatter(curated);
  const summary = data.summary ? `${data.summary}\n\n` : "";
  return `${summary}${body.trim()}`.trim();
}

/** Title for the GitHub Release, e.g. "Shortlisted v3.0.0 · A calmer way to apply". */
export function renderReleaseTitle(version: string, curated: string | null): string {
  const tag = `v${version.replace(/^v/i, "")}`;
  const title = curated ? splitFrontmatter(curated).data.title : "";
  return title ? `Shortlisted ${tag} · ${title}` : `Shortlisted ${tag}`;
}

/** Pulls the human title back out of a release name built by renderReleaseTitle. */
export function titleFromReleaseName(name: string | null | undefined): string | null {
  if (!name) return null;
  const m = name.match(/·\s*(.+)$/);
  return m ? m[1].trim() : null;
}

// ---------------------------------------------------------------------------
// Notes fragments: each branch/PR writes release-notes/next/<branch>.md while
// the work happens (the version isn't known until release). At release time
// all fragments are merged into one release-notes/<version>.md.
// ---------------------------------------------------------------------------

export interface NotesFragment {
  /** File name, used for a stable order. */
  name: string;
  text: string;
}

const KIND_ORDER: NotesSectionKind[] = ["new", "improved", "fixed", "notes", "other"];
const KIND_HEADING: Record<NotesSectionKind, string> = {
  new: "What's New",
  improved: "Improved",
  fixed: "Fixed",
  notes: "Before you update",
  other: "Other changes",
};

/** Splits a markdown body into raw `### heading` blocks, keeping icon comments. */
function rawSections(body: string): { kind: NotesSectionKind; lines: string[] }[] {
  const out: { kind: NotesSectionKind; lines: string[] }[] = [];
  let current: { kind: NotesSectionKind; lines: string[] } | null = null;
  for (const line of body.split(/\r?\n/)) {
    const heading = line.trim().match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      current = { kind: classifyHeading(heading[1]), lines: [] };
      out.push(current);
      continue;
    }
    if (current) current.lines.push(line.trimEnd());
  }
  return out;
}

/**
 * Merges fragments into one release notes file (with header). The headline
 * (title + summary) comes from a fragment marked `lead: true`, else the first
 * fragment that has a title. Sections are combined in a fixed order.
 */
export function mergeNoteFragments(
  fragments: NotesFragment[],
  meta: { version: string; date: string }
): string {
  const sorted = [...fragments].sort((a, b) => a.name.localeCompare(b.name));
  const parsed = sorted.map((f) => ({ ...splitFrontmatter(f.text), name: f.name }));
  const lead =
    parsed.find((p) => /^(true|yes)$/i.test(p.data.lead || "") && p.data.title) ||
    parsed.find((p) => p.data.title);

  const byKind = new Map<NotesSectionKind, string[][]>();
  for (const p of parsed) {
    for (const s of rawSections(p.body)) {
      const block = s.lines.join("\n").trim();
      if (!block) continue;
      byKind.set(s.kind, [...(byKind.get(s.kind) || []), [block]]);
    }
  }

  const header = [
    "---",
    `version: ${meta.version.replace(/^v/i, "")}`,
    `date: ${meta.date}`,
    ...(lead?.data.title ? [`title: ${lead.data.title}`] : []),
    ...(lead?.data.summary ? [`summary: ${lead.data.summary}`] : []),
    "---",
  ].join("\n");

  const sections = KIND_ORDER.filter((k) => byKind.has(k)).map(
    (k) => `### ${KIND_HEADING[k]}\n\n${byKind.get(k)!.map((b) => b.join("\n")).join("\n\n")}`
  );

  return `${header}\n\n${sections.join("\n\n")}\n`;
}
