#!/usr/bin/env node
/**
 * Compiles desktop/src/{main,preload}.ts into desktop/dist-electron/ using esbuild, and copies
 * the startup loading screen (desktop/src/loading/) with the app logo next to them.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const desktopDir = path.join(repoRoot, "desktop");
const outDir = path.join(desktopDir, "dist-electron");

const require = createRequire(path.join(repoRoot, "web", "package.json"));
const esbuild = require("esbuild");

async function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  await esbuild.build({
    entryPoints: [
      path.join(desktopDir, "src", "main.ts"),
      path.join(desktopDir, "src", "preload.ts"),
    ],
    outdir: outDir,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    external: ["electron", "electron-updater"],
    tsconfig: path.join(desktopDir, "tsconfig.json"),
    logLevel: "info",
  });

  const loadingOut = path.join(outDir, "loading");
  fs.mkdirSync(loadingOut, { recursive: true });
  fs.copyFileSync(
    path.join(desktopDir, "src", "loading", "loading.html"),
    path.join(loadingOut, "loading.html")
  );
  fs.copyFileSync(
    path.join(repoRoot, "web", "public", "logo-mark.png"),
    path.join(loadingOut, "logo-mark.png")
  );
}

main().catch((err) => {
  console.error("[build-desktop-main] Failed:", err);
  process.exit(1);
});
