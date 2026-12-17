/**
 * Theme guard: fails when a component uses a raw Tailwind palette color
 * (bg-white, text-slate-700, border-emerald-200, from-indigo-500, bg-[#fff], ...)
 * instead of a semantic theme token (bg-card, text-foreground, border-success-border, ...).
 *
 * Tokens live in src/app/globals.css and flip automatically between light and dark.
 * Allowed: black/white overlays with opacity (bg-black/40), and any line containing
 * the marker `theme-exempt` (use sparingly, with a reason).
 *
 * Usage: npm run lint:colors
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(process.cwd(), "src");
const UTILS =
  "bg|text|border(?:-[trblxyse])?|divide|ring-offset|ring|outline|from|via|to|fill|stroke|placeholder|decoration|shadow|accent|caret";
const HUES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|navy";

const RAW = new RegExp(
  [
    // Palette steps: text-slate-700, bg-emerald-50/60
    `(?<![\\w-])(?:${UTILS})-(?:${HUES})-\\d{2,3}(?![\\w-])`,
    // Plain white/black without an opacity modifier: bg-white, text-black
    `(?<![\\w-])(?:${UTILS})-(?:white|black)(?![\\w/-])`,
    // White with opacity is still a light-only color: bg-white/80
    `(?<![\\w-])(?:${UTILS})-white\\/`,
    // Arbitrary hex/rgb colors: bg-[#fff], text-[rgb(0,0,0)]
    `(?<![\\w-])(?:${UTILS})-\\[(?:#|rgb|hsl|oklch)`,
  ].join("|"),
  "g",
);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|jsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

const violations: string[] = [];
for (const file of walk(ROOT)) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (line.includes("theme-exempt")) return;
    for (const match of line.matchAll(RAW)) {
      violations.push(`${relative(process.cwd(), file)}:${i + 1}  ${match[0]}`);
    }
  });
}

if (violations.length) {
  console.error(
    `✖ ${violations.length} raw color class(es). Use semantic theme tokens instead (see AGENTS.md "Theming"):\n`,
  );
  console.error(violations.join("\n"));
  process.exit(1);
}
console.log("✔ No raw color classes — all colors use theme tokens.");
