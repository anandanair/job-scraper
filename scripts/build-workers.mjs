#!/usr/bin/env node
/**
 * Bundles Shortlisted's TypeScript background workers into standalone .cjs files
 * under web/dist-workers/ so packaged Portable and Electron builds can execute
 * them directly with Node.js (zero tsx / TypeScript runtime overhead).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const webDir = path.join(repoRoot, "web");
const outDir = path.join(webDir, "dist-workers");

const require = createRequire(path.join(webDir, "package.json"));
const esbuild = require("esbuild");

const WORKERS = [
  "visit.ts",
  "scrape-jobs.ts",
  "score-jobs.ts",
  "first-run.ts",
  "customize-resumes.ts",
  "job-manager.ts",
  "migrate.ts",
  "parse-resume.ts",
  "check-schedule.ts",
  "run-scheduled-pipeline.ts",
  "db-host.ts",
];

async function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const entryPoints = WORKERS.map((file) => path.join(webDir, "scripts", file));

  await esbuild.build({
    entryPoints,
    outdir: outDir,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    sourcemap: false,
    minify: false,
    outExtension: { ".js": ".cjs" },
    tsconfig: path.join(webDir, "tsconfig.json"),
    // PGlite resolves its .wasm/.data files next to its own package, so it stays external
    // (staged into node_modules by stage-standalone.mjs). pg-native is an optional pg add-on.
    external: ["impit", "impit-*", "pdfkit", "pdfjs-dist", "@napi-rs/*", "@electric-sql/*", "pg-native"],
    logLevel: "info",
  });

  console.log(`[build-workers] Built ${WORKERS.length} compiled workers in ${outDir}`);
}

main().catch((err) => {
  console.error("[build-workers] Failed:", err);
  process.exit(1);
});
