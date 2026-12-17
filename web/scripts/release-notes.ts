/**
 * Builds the GitHub Release title and body for one version.
 *
 *   npx tsx web/scripts/release-notes.ts 3.0.0 --title-file title.txt --body-file body.md
 *
 * Uses release-notes/<version>.md when it exists (hand-written notes); otherwise
 * the version's CHANGELOG.md section, cleaned up for people rather than
 * developers. Run from the repository root (CI does).
 */
import fs from "fs";
import path from "path";
import {
  cleanAutoChangelog,
  extractChangelogSection,
  renderReleaseBody,
  renderReleaseTitle,
} from "../src/lib/whats-new/notes";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] ?? null : null;
}

const version = (process.argv[2] || "").replace(/^v/i, "");
if (!/^\d+\.\d+\.\d+/.test(version)) {
  console.error("Usage: release-notes.ts <version> [--title-file f] [--body-file f]");
  process.exit(1);
}

const root = process.cwd();
const curatedPath = path.join(root, "release-notes", `${version}.md`);
const curated = fs.existsSync(curatedPath) ? fs.readFileSync(curatedPath, "utf-8") : null;

let body: string;
if (curated) {
  body = renderReleaseBody(curated);
} else {
  const changelogPath = path.join(root, "CHANGELOG.md");
  const changelog = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, "utf-8") : "";
  const section = extractChangelogSection(changelog, version);
  body = section ? cleanAutoChangelog(section) : `JobTrack v${version}`;
}

const title = renderReleaseTitle(version, curated);

const titleFile = arg("--title-file");
const bodyFile = arg("--body-file");
if (titleFile) fs.writeFileSync(titleFile, `${title}\n`);
if (bodyFile) fs.writeFileSync(bodyFile, `${body}\n`);
if (!titleFile && !bodyFile) {
  console.log(`# ${title}\n\n${body}`);
}
console.error(`[release-notes] v${version}: ${curated ? "hand-written notes" : "cleaned changelog"}`);
