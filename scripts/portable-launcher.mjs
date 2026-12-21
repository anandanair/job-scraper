#!/usr/bin/env node
/**
 * Shortlisted Portable Launcher
 *
 * Starts the prebuilt Next.js standalone server using the bundled Node.js
 * runtime, finds a free localhost port (preferring 3000), waits for health,
 * and opens the user's default browser.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

// Names mirrored from web/src/lib/brand.ts. This file stays self-contained (no local imports):
// it is copied into portable packages on its own.
const APP_NAME = "Shortlisted";
const LEGACY_APP_NAME = "JobTrack";
const META_DIR_NAME = ".shortlisted";
const LEGACY_META_DIR_NAME = ".jobtrack";
/** Launcher files at the portable root: the new name, and the one v3.3 updaters still manage. */
export const LAUNCHER_NAMES = { win32: "Shortlisted.bat", other: "Shortlisted.command" };
export const LEGACY_LAUNCHER_NAMES = { win32: "JobTrack.bat", other: "JobTrack.command" };

/** Reads SHORTLISTED_<key>, falling back to the pre-rename JOBTRACK_<key>. */
function appEnv(key) {
  const current = process.env[`SHORTLISTED_${key}`];
  if (current && current.trim()) return current;
  const legacy = process.env[`JOBTRACK_${key}`];
  if (legacy && legacy.trim()) return legacy;
  return undefined;
}

/** The double-click launcher for a portable package (both names get the same contents). */
export function windowsLauncherScript() {
  return [
    "@echo off",
    "setlocal",
    `title ${APP_NAME}`,
    'cd /d "%~dp0"',
    'if not exist "runtime\\node.exe" (',
    "  echo [ERROR] Bundled runtime\\node.exe not found.",
    "  pause",
    "  exit /b 1",
    ")",
    '"%~dp0runtime\\node.exe" "%~dp0scripts\\portable-launcher.mjs" %*',
    "if %errorlevel% neq 0 pause",
    "",
  ].join("\r\n");
}

export function macLauncherScript() {
  return [
    "#!/usr/bin/env bash",
    'DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'cd "$DIR"',
    'exec "$DIR/runtime/node" "$DIR/scripts/portable-launcher.mjs" "$@"',
    "",
  ].join("\n");
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const portableRoot = path.resolve(__dirname, "..");
const appRoot = fs.existsSync(path.join(portableRoot, "app", "web", "server.js"))
  ? path.join(portableRoot, "app")
  : portableRoot;
const webRoot = path.join(appRoot, "web");
const serverEntry = path.join(webRoot, "server.js");

function appDataDirFor(name) {
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), name);
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", name);
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), name.toLowerCase());
}

// --- First-launch moves for installs from before the rename to Shortlisted (v3.4) ----------
// Mirrors desktop/src/migrate.ts. Never deletes or overwrites user data; a step that can't
// finish leaves the old location in use and the next launch tries again.
// TODO(rename cleanup, after 2027-06-21): drop.

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function hasLiveDbHost(dir) {
  try {
    const pid = Number(JSON.parse(fs.readFileSync(path.join(dir, "db-host.json"), "utf8"))?.pid);
    return Number.isInteger(pid) && pid > 0 && isPidAlive(pid);
  } catch {
    return false;
  }
}

function tryRename(from, to) {
  try {
    fs.renameSync(from, to);
    return true;
  } catch {
    return false;
  }
}

function hasUserData(dir) {
  return (
    fs.existsSync(path.join(dir, ".env.local")) ||
    fs.existsSync(path.join(dir, META_DIR_NAME, "db")) ||
    fs.existsSync(path.join(dir, LEGACY_META_DIR_NAME, "db"))
  );
}

/** Moves the JobTrack app-data folder to its new name; returns the folder to use. */
export function migrateAppDataDir(legacyDir, newDir) {
  if (!fs.existsSync(legacyDir) || path.resolve(legacyDir) === path.resolve(newDir)) return newDir;
  if (hasUserData(newDir) || !hasUserData(legacyDir)) return newDir;
  if (
    hasLiveDbHost(path.join(legacyDir, LEGACY_META_DIR_NAME)) ||
    hasLiveDbHost(path.join(legacyDir, META_DIR_NAME))
  ) {
    return legacyDir;
  }
  // All or nothing: a new folder without user data (logs from an earlier start) is set aside,
  // then the old folder is renamed in one step, so settings and database stay together.
  let setAside = null;
  if (fs.existsSync(newDir)) {
    setAside = `${newDir}.before-rename-${Date.now()}`;
    if (!tryRename(newDir, setAside)) return legacyDir;
  }
  if (tryRename(legacyDir, newDir)) {
    if (setAside) {
      try {
        fs.rmSync(setAside, { recursive: true, force: true });
      } catch {
        // only logs; harmless if left behind
      }
    }
    return newDir;
  }
  if (setAside) tryRename(setAside, newDir);
  return legacyDir;
}

/** Moves <dataDir>/.jobtrack to <dataDir>/.shortlisted when safe; returns the folder to use. */
export function migrateMetaDir(dataDir) {
  const current = path.join(dataDir, META_DIR_NAME);
  const legacy = path.join(dataDir, LEGACY_META_DIR_NAME);
  if (!fs.existsSync(legacy)) return current;
  if (hasLiveDbHost(legacy)) return legacy;
  if (!fs.existsSync(current)) {
    if (tryRename(legacy, current)) return current;
    return fs.existsSync(current) ? current : legacy;
  }
  for (const name of fs.readdirSync(legacy)) {
    const target = path.join(current, name);
    if (!fs.existsSync(target)) tryRename(path.join(legacy, name), target);
  }
  try {
    fs.rmdirSync(legacy);
  } catch {
    // leftovers are duplicates of what the new folder already has
  }
  if (!fs.existsSync(path.join(current, "db")) && fs.existsSync(path.join(legacy, "db"))) return legacy;
  return current;
}

/**
 * A v3.3 updater only copies the old launcher name (JobTrack.bat / .command) into the package,
 * so add the new one next to it.
 */
export function ensureLauncherFiles(root, platform = process.platform) {
  const isWin = platform === "win32";
  const target = path.join(root, isWin ? LAUNCHER_NAMES.win32 : LAUNCHER_NAMES.other);
  if (fs.existsSync(target)) return false;
  try {
    fs.writeFileSync(target, isWin ? windowsLauncherScript() : macLauncherScript(), "utf-8");
    if (!isWin) fs.chmodSync(target, 0o755);
    return true;
  } catch {
    return false;
  }
}

function getDefaultDataDir() {
  const explicit = appEnv("DATA_DIR");
  if (explicit?.trim()) return path.resolve(explicit);
  const newDir = appDataDirFor(APP_NAME);
  return migrateAppDataDir(appDataDirFor(LEGACY_APP_NAME), newDir);
}

function checkHealth(port, timeoutMs = 1200) {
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

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function pickPort(preferredStart = 3000, maxAttempts = 50) {
  for (let p = preferredStart; p < preferredStart + maxAttempts; p++) {
    if (await checkHealth(p, 800)) {
      return { port: p, alreadyRunning: true };
    }
    if (await isPortAvailable(p)) {
      return { port: p, alreadyRunning: false };
    }
  }
  throw new Error("Could not find an available localhost port.");
}

function openBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", "", url], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function waitAndOpen(port, targetUrl) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 1200)) {
      openBrowser(targetUrl);
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  openBrowser(targetUrl);
}

async function main() {
  if (!fs.existsSync(serverEntry)) {
    console.error(`[${APP_NAME}] Standalone server not found at: ${serverEntry}`);
    process.exit(1);
  }

  if (appRoot !== portableRoot) ensureLauncherFiles(portableRoot);

  const { port, alreadyRunning } = await pickPort(
    Number(process.env.PORT || 3000) || 3000
  );
  const baseUrl = `http://127.0.0.1:${port}`;

  // Checked before any folder move: a running server (e.g. the one the JobTrack-era updater
  // restarted) still uses the old folders, so they stay put until the next start.
  if (alreadyRunning) {
    console.log(`[${APP_NAME}] Already running at ${baseUrl}. Opening browser...`);
    openBrowser(baseUrl);
    return;
  }

  const dataDir = getDefaultDataDir();
  const metaDir = migrateMetaDir(dataDir);
  fs.mkdirSync(metaDir, { recursive: true });

  const envFile = path.join(dataDir, ".env.local");
  const startUrl = fs.existsSync(envFile) ? baseUrl : `${baseUrl}/setup`;

  console.log("============================================================");
  console.log("                  Shortlisted (Portable)                    ");
  console.log("============================================================");
  console.log(`[*] Starting ${APP_NAME} on ${baseUrl}...`);
  console.log(`[*] App Data: ${dataDir}`);
  console.log(`[*] Close this window or press Ctrl+C to stop ${APP_NAME}.\n`);

  const nodeExe = process.execPath;
  const serverEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    SHORTLISTED_PACKAGED: "portable",
    SHORTLISTED_RUNTIME_DIR: appRoot,
    SHORTLISTED_DATA_DIR: dataDir,
  };

  waitAndOpen(port, startUrl).catch(() => {});

  const child = spawn(nodeExe, [serverEntry], {
    cwd: webRoot,
    env: serverEnv,
    stdio: "inherit",
    windowsHide: false,
  });

  const forwardSignal = (sig) => {
    try {
      child.kill(sig);
    } catch {}
  };
  process.on("SIGINT", () => forwardSignal("SIGINT"));
  process.on("SIGTERM", () => forwardSignal("SIGTERM"));

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

// Run only when started directly (build-portable.mjs and tests import the helpers above).
const isEntry = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntry) {
  main().catch((err) => {
    console.error(`[${APP_NAME}] Launch failed:`, err?.message || err);
    process.exit(1);
  });
}
