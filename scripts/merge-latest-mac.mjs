#!/usr/bin/env node
/**
 * Merges the per-architecture latest-mac.yml files that electron-builder writes
 * on separate arm64 and x64 runners into one, so electron-updater finds the
 * right zip for both Apple Silicon and Intel Macs.
 *
 * Usage: node scripts/merge-latest-mac.mjs <out.yml> <in-a.yml> <in-b.yml> [...]
 *
 * The format is the small, fixed shape electron-builder emits:
 *   version: x.y.z
 *   files:
 *     - url: ...
 *       sha512: ...
 *       size: ...
 *   path: ...
 *   sha512: ...
 *   releaseDate: '...'
 * The first input supplies the top-level fields; every input's files are kept.
 */

import fs from "node:fs";

function splitYaml(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const head = [];
  const files = [];
  const tail = [];
  let section = "head";
  let current = null;
  for (const line of lines) {
    if (line === "files:") {
      section = "files";
      continue;
    }
    if (section === "files") {
      if (line.startsWith("  - ")) {
        current = [line];
        files.push(current);
        continue;
      }
      if (line.startsWith("    ") && current) {
        current.push(line);
        continue;
      }
      section = "tail";
    }
    if (line.trim() === "") continue;
    (section === "head" ? head : tail).push(line);
  }
  return { head, files, tail };
}

function urlOf(entry) {
  return entry[0].replace(/^ {2}- url: /, "").trim();
}

const [out, ...inputs] = process.argv.slice(2);
if (!out || inputs.length < 2) {
  console.error("Usage: merge-latest-mac.mjs <out.yml> <in-a.yml> <in-b.yml> [...]");
  process.exit(1);
}

const parsed = inputs.map((file) => splitYaml(fs.readFileSync(file, "utf8")));
const versions = new Set(
  parsed.map((p) => p.head.find((l) => l.startsWith("version:"))),
);
if (versions.size !== 1) {
  console.error(`Version mismatch between inputs: ${[...versions].join(", ")}`);
  process.exit(1);
}

const seen = new Set();
const files = [];
for (const p of parsed) {
  for (const entry of p.files) {
    const url = urlOf(entry);
    if (seen.has(url)) continue;
    seen.add(url);
    files.push(entry);
  }
}

const [first] = parsed;
const merged = [
  ...first.head,
  "files:",
  ...files.flat(),
  ...first.tail,
  "",
].join("\n");

fs.writeFileSync(out, merged);
console.log(`Merged ${files.length} files into ${out}:`);
for (const entry of files) console.log(`  ${urlOf(entry)}`);
