#!/usr/bin/env node
/**
 * Stages Next.js standalone + compiled workers + SQL/release-notes into
 * desktop/resources/app/ for electron-builder packaging.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stageStandaloneApp } from "./lib/stage-standalone.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const webDir = path.join(repoRoot, "web");
const desktopDir = path.join(repoRoot, "desktop");
const appDir = path.join(desktopDir, "resources", "app");

function main() {
  const skipBuild = process.argv.includes("--skip-build");
  stageStandaloneApp({ repoRoot, targetAppDir: appDir, skipBuild });

  // Sync desktop/package.json version with root package.json for electron-builder & autoUpdater
  const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf-8"));
  const desktopPkgPath = path.join(desktopDir, "package.json");
  const desktopPkg = JSON.parse(fs.readFileSync(desktopPkgPath, "utf-8"));
  const cleanVer = String(rootPkg.version || "0.0.0").trim().replace(/^v/i, "");
  if (desktopPkg.version !== cleanVer) {
    desktopPkg.version = cleanVer;
    fs.writeFileSync(desktopPkgPath, JSON.stringify(desktopPkg, null, 2) + "\n", "utf-8");
  }

  const pngSrc = path.join(webDir, "public", "web-app-manifest-192x192.png");
  const trayDest = path.join(repoRoot, "assets", "tray-icon.png");
  if (fs.existsSync(pngSrc) && !fs.existsSync(trayDest)) {
    fs.copyFileSync(pngSrc, trayDest);
  }

  console.log(`[build-desktop-resources] Staged Electron app resources at ${appDir}`);
}

main();
