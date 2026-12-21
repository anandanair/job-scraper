/**
 * Builds the GitHub Release title and body for one version.
 *
 *   npx tsx web/scripts/release-notes.ts 3.0.0 --title-file t.txt --body-file b.md [--finalize]
 *   npx tsx web/scripts/release-notes.ts next     # preview the merged fragments
 *
 * Source, in order: release-notes/<version>.md, else every fragment in
 * release-notes/next/ merged, else the version's CHANGELOG.md section cleaned
 * up. --finalize writes the merged fragments to release-notes/<version>.md and
 * deletes them, so the next release starts empty. Run from the repository root.
 * The body ends with a "which file do I download?" guide (not in the preview).
 */
import fs from "fs";
import path from "path";
import {
  cleanAutoChangelog,
  extractChangelogSection,
  mergeNoteFragments,
  renderReleaseBody,
  renderReleaseTitle,
} from "../src/lib/whats-new/notes";
import { renderDownloadGuide } from "../src/lib/whats-new/downloads";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] ?? null : null;
}

const raw = (process.argv[2] || "").replace(/^v/i, "");
const preview = raw === "next";
const version = preview ? "0.0.0" : raw;
if (!preview && !/^\d+\.\d+\.\d+/.test(version)) {
  console.error("Usage: release-notes.ts <version|next> [--title-file f] [--body-file f] [--finalize]");
  process.exit(1);
}

const root = process.cwd();
const notesDir = path.join(root, "release-notes");
const fragmentsDir = path.join(notesDir, "next");
const versionFile = path.join(notesDir, `${version}.md`);
const today = new Date().toISOString().slice(0, 10);

const fragmentFiles = fs.existsSync(fragmentsDir)
  ? fs.readdirSync(fragmentsDir).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
  : [];

let curated: string | null = null;
let source: string;
if (!preview && fs.existsSync(versionFile)) {
  curated = fs.readFileSync(versionFile, "utf-8");
  source = `release-notes/${version}.md`;
} else if (fragmentFiles.length) {
  curated = mergeNoteFragments(
    fragmentFiles.map((name) => ({ name, text: fs.readFileSync(path.join(fragmentsDir, name), "utf-8") })),
    { version, date: today }
  );
  source = `${fragmentFiles.length} fragment(s) in release-notes/next/`;
} else {
  source = "cleaned CHANGELOG.md";
}

let body: string;
if (curated) {
  body = renderReleaseBody(curated);
} else {
  const changelogPath = path.join(root, "CHANGELOG.md");
  const changelog = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, "utf-8") : "";
  const section = extractChangelogSection(changelog, version);
  body = section ? cleanAutoChangelog(section) : `Shortlisted v${version}`;
}

if (!preview) body = `${body}\n\n${renderDownloadGuide(version)}`;

const title = preview ? "Shortlisted (next release)" : renderReleaseTitle(version, curated);

const titleFile = arg("--title-file");
const bodyFile = arg("--body-file");
if (titleFile) fs.writeFileSync(titleFile, `${title}\n`);
if (bodyFile) fs.writeFileSync(bodyFile, `${body}\n`);
if (!titleFile && !bodyFile) console.log(`# ${title}\n\n${body}`);

if (process.argv.includes("--finalize") && !preview && fragmentFiles.length && !fs.existsSync(versionFile)) {
  fs.writeFileSync(versionFile, curated!);
  for (const f of fragmentFiles) fs.unlinkSync(path.join(fragmentsDir, f));
  console.error(`[release-notes] wrote release-notes/${version}.md and removed ${fragmentFiles.length} fragment(s)`);
}

console.error(`[release-notes] v${version}: ${source}`);
