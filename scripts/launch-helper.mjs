#!/usr/bin/env node
/**
 * Shortlisted Cross-Platform Launch Helper
 *
 * Shared by start.bat, start.sh, install.ps1, install.bat, and install.sh:
 *  - --check-running : exits 0 if Shortlisted health endpoint responds on port
 *  - --ensure-build  : ensures dependencies (lock-hash) and production .next build exist
 *                      and prints "start" or "dev" (if build failed) on stdout
 *  - --wait-open URL : polls /api/system/health until ready, then opens browser URL
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";

function getArg(flag, fallback = "") {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

function checkHealth(port = 3000, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      `http://127.0.0.1:${port}/api/system/health`,
      { timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function readPackageVersion(repoRoot) {
  for (const p of [
    path.join(repoRoot, "package.json"),
    path.join(repoRoot, "web", "package.json"),
  ]) {
    if (fs.existsSync(p)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
        if (parsed.version) return String(parsed.version).trim().replace(/^v/i, "");
      } catch {}
    }
  }
  return "0.0.0";
}

function runNpm(args, cwd) {
  // Route child stdout to stderr (fd 2) so --ensure-build's machine-readable
  // stdout ("start" | "dev") is never polluted by npm install / next build logs,
  // while still streaming live build output to the user's terminal.
  return spawnSync("npm", args, {
    cwd,
    stdio: ["inherit", 2, 2],
    shell: process.platform === "win32",
  });
}

function ensureBuild(repoRoot) {
  const webDir = path.join(repoRoot, "web");
  const lockPath = path.join(webDir, "package-lock.json");
  const hashFile = path.join(webDir, ".installed-lock-hash");
  const nodeModules = path.join(webDir, "node_modules");

  const desiredHash = fs.existsSync(lockPath)
    ? crypto.createHash("sha256").update(fs.readFileSync(lockPath)).digest("hex")
    : "";
  const currentHash = fs.existsSync(hashFile)
    ? fs.readFileSync(hashFile, "utf-8").trim()
    : "";

  if (!fs.existsSync(nodeModules) || (desiredHash && desiredHash !== currentHash)) {
    console.error("[*] Installing/verifying dependencies...");
    const installRes = runNpm(["install"], webDir);
    if (installRes.status === 0 && desiredHash) {
      fs.writeFileSync(hashFile, desiredHash, "utf-8");
    } else if (installRes.status !== 0) {
      console.error("[!] Dependency installation (npm install) encountered an error.");
    }
  }

  const version = readPackageVersion(repoRoot);
  const nextDir = path.join(webDir, ".next");
  const buildIdPath = path.join(nextDir, "BUILD_ID");
  const markerPath = path.join(nextDir, ".shortlisted-build-version");
  // Builds made before the rename to Shortlisted wrote .jobtrack-build-version.
  const legacyMarkerPath = path.join(nextDir, ".jobtrack-build-version");
  const builtVersion = [markerPath, legacyMarkerPath]
    .filter((file) => fs.existsSync(file))
    .map((file) => fs.readFileSync(file, "utf-8").trim())[0] ?? "";

  if (!fs.existsSync(buildIdPath) || builtVersion !== version) {
    console.error(`[*] Building production app bundle for v${version} (one-time per version)...`);
    const buildRes = runNpm(["run", "build"], webDir);
    if (buildRes.status === 0 && fs.existsSync(buildIdPath)) {
      fs.writeFileSync(markerPath, version, "utf-8");
    } else {
      console.error("[!] Production build skipped/failed; falling back to dev server.");
      process.stdout.write("dev");
      return;
    }
  }

  process.stdout.write("start");
}

function openBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function waitAndOpen(url, port = 3000) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 1200)) {
      openBrowser(url);
      return;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  // Fallback: open anyway after timeout
  openBrowser(url);
}

async function main() {
  const port = parseInt(getArg("--port", "3000"), 10) || 3000;
  const repoRoot = path.resolve(getArg("--repo-root", process.cwd()));

  if (process.argv.includes("--check-running")) {
    const alive = await checkHealth(port, 1200);
    process.exit(alive ? 0 : 1);
  }

  if (process.argv.includes("--ensure-build")) {
    ensureBuild(repoRoot);
    return;
  }

  const openUrl = getArg("--wait-open");
  if (openUrl) {
    await waitAndOpen(openUrl, port);
  }
}

main().catch(() => process.exit(1));
