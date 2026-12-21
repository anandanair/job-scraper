#!/usr/bin/env node
/**
 * Shortlisted Portable Package Builder
 *
 * Usage:
 *   node scripts/build-portable.mjs [--platform win32|darwin] [--arch x64|arm64] [--skip-build] [--use-local-node] [--zip]
 */

import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { copyDir, runOrThrow, stageStandaloneApp } from "./lib/stage-standalone.mjs";
import {
  LAUNCHER_NAMES,
  LEGACY_LAUNCHER_NAMES,
  macLauncherScript,
  windowsLauncherScript,
} from "./portable-launcher.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const DEFAULT_NODE_VERSION = "22.14.0";

function getArg(flag, fallback = "") {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf-8"));
  return String(pkg.version || "0.0.0").trim().replace(/^v/i, "");
}

function downloadToFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "User-Agent": "Shortlisted-Builder" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadToFile(res.headers.location, destPath).then(resolve, reject);
        return;
      }
      if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
        reject(new Error(`HTTP ${res.statusCode} downloading ${url}`));
        return;
      }
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const out = fs.createWriteStream(destPath);
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve(destPath)));
      out.on("error", reject);
    });
    req.on("error", reject);
  });
}

async function stageNodeRuntime({ platform, arch, runtimeDir, useLocalNode, nodeVersion }) {
  fs.mkdirSync(runtimeDir, { recursive: true });
  const targetBin = path.join(runtimeDir, platform === "win32" ? "node.exe" : "node");

  if (useLocalNode) {
    if (platform !== process.platform || arch !== process.arch) {
      throw new Error("--use-local-node requires matching host platform and arch.");
    }
    fs.copyFileSync(process.execPath, targetBin);
    if (platform !== "win32") fs.chmodSync(targetBin, 0o755);
    console.log(`[build-portable] Copied local Node runtime (${process.version})`);
    return;
  }

  const cacheDir = path.join(repoRoot, ".cache", "node-runtime");
  fs.mkdirSync(cacheDir, { recursive: true });

  if (platform === "win32") {
    const folder = `node-v${nodeVersion}-win-${arch}`;
    const archivePath = path.join(cacheDir, `${folder}.zip`);
    const extractDir = path.join(cacheDir, folder);
    if (!fs.existsSync(archivePath)) {
      const url = `https://nodejs.org/dist/v${nodeVersion}/${folder}.zip`;
      console.log(`[build-portable] Downloading ${url}...`);
      await downloadToFile(url, archivePath);
    }
    if (!fs.existsSync(path.join(extractDir, "node.exe"))) {
      fs.rmSync(extractDir, { recursive: true, force: true });
      // Windows' built-in bsdtar reads zip files; Expand-Archive breaks on some runners'
      // PowerShell builds and its errors don't fail the process.
      runOrThrow(windowsTar(), ["-xf", archivePath, "-C", cacheDir], cacheDir);
      if (!fs.existsSync(path.join(extractDir, "node.exe"))) {
        throw new Error(`Extracting ${archivePath} did not produce ${extractDir}\\node.exe`);
      }
    }
    fs.copyFileSync(path.join(extractDir, "node.exe"), targetBin);
    return;
  }

  if (platform === "darwin") {
    const folder = `node-v${nodeVersion}-darwin-${arch}`;
    const archivePath = path.join(cacheDir, `${folder}.tar.gz`);
    const extractDir = path.join(cacheDir, folder);
    if (!fs.existsSync(archivePath)) {
      const url = `https://nodejs.org/dist/v${nodeVersion}/${folder}.tar.gz`;
      console.log(`[build-portable] Downloading ${url}...`);
      await downloadToFile(url, archivePath);
    }
    if (!fs.existsSync(path.join(extractDir, "bin", "node"))) {
      fs.rmSync(extractDir, { recursive: true, force: true });
      runOrThrow("tar", ["-xzf", archivePath, "-C", cacheDir], cacheDir);
    }
    fs.copyFileSync(path.join(extractDir, "bin", "node"), targetBin);
    fs.chmodSync(targetBin, 0o755);
    return;
  }

  throw new Error(`Unsupported portable target platform: ${platform}`);
}

// Git for Windows puts GNU tar on PATH, which can't read zips and treats "D:" as a remote host.
function windowsTar() {
  return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
}

function createZipArchive(sourceDir, zipOutPath) {
  fs.mkdirSync(path.dirname(zipOutPath), { recursive: true });
  if (fs.existsSync(zipOutPath)) fs.unlinkSync(zipOutPath);

  if (process.platform === "win32") {
    // Built-in Windows bsdtar (tar.exe) is ~15x faster than PowerShell Compress-Archive
    // on folders with many small files in node_modules.
    const tarRes = spawnSync(windowsTar(), ["-a", "-c", "-f", zipOutPath, "."], {
      cwd: sourceDir,
      stdio: "inherit",
    });
    if (tarRes.status === 0 && fs.existsSync(zipOutPath)) {
      return;
    }
    runOrThrow(
      "powershell",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `Compress-Archive -Path '${sourceDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipOutPath.replace(/'/g, "''")}' -Force`,
      ],
      repoRoot
    );
  } else if (process.platform === "darwin") {
    runOrThrow("ditto", ["-c", "-k", "--sequesterRsrc", sourceDir, zipOutPath], repoRoot);
  } else {
    runOrThrow("zip", ["-rq", zipOutPath, "."], sourceDir);
  }
}

async function main() {
  const platform = getArg("--platform", process.platform);
  const arch = getArg("--arch", process.arch);
  const nodeVersion = getArg("--node-version", DEFAULT_NODE_VERSION);
  const skipBuild = hasFlag("--skip-build");
  const useLocalNode = hasFlag("--use-local-node");
  const makeZip = hasFlag("--zip");

  const version = readVersion();
  const shortOs = platform === "win32" ? "win" : platform === "darwin" ? "mac" : platform;
  const distBase = path.join(repoRoot, "dist");
  const stageName = `Shortlisted-portable-${shortOs}-${arch}`;
  const stageDir = path.join(distBase, stageName);
  const appDir = path.join(stageDir, "app");
  const runtimeDir = path.join(stageDir, "runtime");
  const scriptsOutDir = path.join(stageDir, "scripts");

  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(scriptsOutDir, { recursive: true });

  stageStandaloneApp({ repoRoot, targetAppDir: appDir, skipBuild });

  if (fs.existsSync(path.join(repoRoot, "assets"))) {
    copyDir(path.join(repoRoot, "assets"), path.join(stageDir, "assets"));
  }

  const marker = JSON.stringify(
    { version, platform, arch, mode: "portable", builtAt: new Date().toISOString() },
    null,
    2
  );
  // Both marker names: a v3.3 updater only copies .jobtrack-portable into an existing package.
  // TODO(rename cleanup, after 2027-06-21): drop the legacy marker and launcher.
  for (const markerName of [".shortlisted-portable", ".jobtrack-portable"]) {
    fs.writeFileSync(path.join(appDir, markerName), marker, "utf-8");
    fs.writeFileSync(path.join(stageDir, markerName), marker, "utf-8");
  }

  fs.copyFileSync(
    path.join(repoRoot, "scripts", "portable-launcher.mjs"),
    path.join(scriptsOutDir, "portable-launcher.mjs")
  );
  fs.copyFileSync(
    path.join(repoRoot, "scripts", "updater.mjs"),
    path.join(scriptsOutDir, "updater.mjs")
  );

  await stageNodeRuntime({ platform, arch, runtimeDir, useLocalNode, nodeVersion });

  // The new launcher, plus the old name a v3.3 updater copies over (same contents).
  if (platform === "win32") {
    for (const name of [LAUNCHER_NAMES.win32, LEGACY_LAUNCHER_NAMES.win32]) {
      fs.writeFileSync(path.join(stageDir, name), windowsLauncherScript(), "utf-8");
    }
  } else {
    for (const name of [LAUNCHER_NAMES.other, LEGACY_LAUNCHER_NAMES.other]) {
      const cmdPath = path.join(stageDir, name);
      fs.writeFileSync(cmdPath, macLauncherScript(), "utf-8");
      fs.chmodSync(cmdPath, 0o755);
    }
  }

  console.log(`[build-portable] Portable bundle ready: ${stageDir}`);

  if (makeZip) {
    const zipPath = path.join(distBase, `${stageName}.zip`);
    console.log(`[build-portable] Creating archive ${zipPath}...`);
    createZipArchive(stageDir, zipPath);
    console.log(`[build-portable] Created ${zipPath}`);
  }
}

main().catch((err) => {
  console.error("[build-portable] Failed:", err?.message || err);
  process.exit(1);
});
