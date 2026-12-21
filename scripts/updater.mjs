#!/usr/bin/env node
/**
 * Shortlisted Updater & Build Guard
 *
 * Zero-dependency ESM script (it is copied to the OS temp folder and run from
 * there, so it must stay a single self-contained file). It handles:
 *  - In-app updates (--restart): waits for the server to stop, serves a live
 *    progress page + /api/system/update-status on the same port while the app
 *    is down, restarts Shortlisted, checks the new version answers, and checks
 *    the database.
 *  - Terminal updates (update.bat / update.sh): the same steps, shown as a
 *    short checklist; npm and build output go to .shortlisted/last-update.log.
 *  - Automatic rollback: on any failure the previous code, dependencies and
 *    build are restored (and the old server restarted for in-app updates).
 *  - --build-only (start.bat): self-healing npm install + production build.
 *
 * Steps: Download → Install → Build → Restart → Database. Progress is written
 * to .shortlisted/update-status.json, which the app and the status server serve.
 */

import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import http from "http";
import https from "https";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath, pathToFileURL } from "url";

// Names mirrored from web/src/lib/brand.ts. This file stays self-contained (no local imports):
// the app runs it from a temp copy so it can replace the install, itself included.
// TODO(rename cleanup, after 2027-06-21): drop the LEGACY_* fallbacks.
const APP_NAME = "Shortlisted";
const META_DIR_NAME = ".shortlisted";
const LEGACY_META_DIR_NAME = ".jobtrack";
const PORTABLE_MARKER = ".shortlisted-portable";
const LEGACY_PORTABLE_MARKER = ".jobtrack-portable";
const BUILD_VERSION_MARKER = ".shortlisted-build-version";
const LEGACY_BUILD_VERSION_MARKER = ".jobtrack-build-version";

/** Reads SHORTLISTED_<key>, falling back to the pre-rename JOBTRACK_<key>. */
function appEnv(key) {
  const current = process.env[`SHORTLISTED_${key}`];
  if (current && current.trim()) return current;
  const legacy = process.env[`JOBTRACK_${key}`];
  if (legacy && legacy.trim()) return legacy;
  return undefined;
}

const UPSTREAM_OWNER = "anandanair";
const UPSTREAM_REPO = "shortlisted";
const UPSTREAM_GIT_URL = `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}.git`;

/** How long the restarted server gets to answer on the expected version. */
const HEALTH_TIMEOUT_MS = 90_000;
/** Free disk space needed before starting (download + npm + build). */
const MIN_FREE_BYTES = 1024 * 1024 * 1024;

const PRESERVED_RELATIVE_PATHS = new Set([
  ".env",
  ".env.local",
  "web/.env",
  "web/.env.local",
  "resume.pdf",
  "resume.json",
  "node_modules",
  "web/node_modules",
  "web/.next",
  "web/.installed-lock-hash",
  META_DIR_NAME,
  LEGACY_META_DIR_NAME,
  ".git",
  "customized_resumes",
]);

export const STEPS = [
  { id: "download", label: "Download" },
  { id: "install", label: "Install" },
  { id: "build", label: "Build" },
  { id: "restart", label: "Restart" },
  { id: "database", label: "Database" },
];

function parseArgs(argv) {
  const opts = {
    repoRoot: process.cwd(),
    dataDir: null,
    waitPid: null,
    tag: null,
    channel: null,
    port: "3000",
    buildOnly: false,
    portable: false,
    stash: false,
    restart: false,
    cleanupSelf: false,
    updateId: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--repo-root" && argv[i + 1]) opts.repoRoot = path.resolve(argv[++i]);
    else if (arg === "--data-dir" && argv[i + 1]) opts.dataDir = path.resolve(argv[++i]);
    else if (arg === "--wait-pid" && argv[i + 1]) opts.waitPid = parseInt(argv[++i], 10);
    else if (arg === "--tag" && argv[i + 1]) opts.tag = argv[++i];
    else if (arg === "--channel" && argv[i + 1]) opts.channel = argv[++i];
    else if (arg === "--port" && argv[i + 1]) opts.port = argv[++i];
    else if (arg === "--update-id" && argv[i + 1]) opts.updateId = argv[++i];
    else if (arg === "--build-only") opts.buildOnly = true;
    else if (arg === "--portable") opts.portable = true;
    else if (arg === "--stash") opts.stash = true;
    else if (arg === "--restart") opts.restart = true;
    else if (arg === "--cleanup-self") opts.cleanupSelf = true;
  }

  return opts;
}

// ---------------------------------------------------------------------------
// Logging: the log file gets everything; the terminal gets a short checklist.
// ---------------------------------------------------------------------------

/** When set, child process output goes to this file descriptor (the log). */
let commandOutputFd = null;

function createLogger(repoRoot, writeLogFile) {
  const logDir = path.join(repoRoot, META_DIR_NAME);
  const logPath = path.join(logDir, "last-update.log");
  let fd = null;
  if (writeLogFile) {
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(logPath, `=== Shortlisted Updater Started ${new Date().toISOString()} ===\n`, "utf-8");
    fd = fs.openSync(logPath, "a");
  }

  const write = (line, toConsole) => {
    if (fd !== null) fs.writeSync(fd, line + "\n");
    if (toConsole) toConsole(line);
  };

  return {
    logPath,
    fd,
    /** Echo to the console only when there is no log file (build-only mode). */
    info(msg) {
      write(`[Shortlisted] ${msg}`, fd === null ? console.log : null);
    },
    warn(msg) {
      write(`[Shortlisted][WARN] ${msg}`, fd === null ? console.warn : null);
    },
    error(msg) {
      write(`[Shortlisted][ERROR] ${msg}`, fd === null ? console.error : null);
    },
    tail(lines = 30) {
      try {
        const text = fs.readFileSync(logPath, "utf-8");
        return text.split(/\r?\n/).filter(Boolean).slice(-lines).join("\n");
      } catch {
        return "";
      }
    },
    close() {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
        fd = null;
      }
    },
  };
}

/** Short checklist on the terminal for update.bat / update.sh. */
function createReporter(enabled) {
  const tty = Boolean(process.stdout.isTTY);
  const labels = Object.fromEntries(STEPS.map((s) => [s.id, s.label]));
  const started = {};
  const out = (s) => enabled && process.stdout.write(s);
  const pad = (s) => s.padEnd(10);

  return {
    header(from, to) {
      out(`\n  Shortlisted update  ·  v${from} → ${to ? `v${to}` : "latest"}\n\n`);
    },
    start(id, detail) {
      started[id] = Date.now();
      out(`  …  ${pad(labels[id])}${detail ? `  ${detail}` : ""}${tty ? "" : "\n"}`);
    },
    end(id, mark, detail) {
      const secs = started[id] ? Math.round((Date.now() - started[id]) / 1000) : null;
      const note = detail || (secs !== null ? `${secs}s` : "");
      out(`${tty ? "\r\x1b[2K" : ""}  ${mark}  ${pad(labels[id])}${note ? `  ${note}` : ""}\n`);
    },
    line(text = "") {
      out(`${text}\n`);
    },
  };
}

// ---------------------------------------------------------------------------
// Status file (+ the status server that serves it while the app is down)
// ---------------------------------------------------------------------------

export function createStatus(repoRoot, { id, from, interactive }) {
  const dir = path.join(repoRoot, META_DIR_NAME);
  const file = path.join(dir, "update-status.json");
  const data = {
    id: id || crypto.randomUUID(),
    state: "running",
    from,
    to: null,
    interactive,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    step: null,
    message: null,
    logTail: null,
    steps: STEPS.map((s) => ({ id: s.id, label: s.label, state: "pending", detail: null })),
  };

  const save = () => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      fs.renameSync(tmp, file);
    } catch {
      // Status is best effort; the update itself must not fail because of it.
    }
  };

  const setStep = (id, state, detail = null) => {
    const step = data.steps.find((s) => s.id === id);
    if (!step) return;
    step.state = state;
    step.detail = detail;
    if (state === "active") data.step = id;
    save();
  };

  save();
  return { data, save, setStep };
}

function isLocalHost(hostHeader) {
  const host = String(hostHeader || "")
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/^\[|\]$/g, "");
  const extra = String(appEnv("ALLOWED_HOSTS") || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return ["localhost", "127.0.0.1", "::1"].includes(host) || extra.includes(host);
}

/** Serves progress on the app's port while Shortlisted itself is stopped. */
export function startStatusServer(port, status, log) {
  const server = http.createServer((req, res) => {
    if (!isLocalHost(req.headers.host)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden host" }));
      return;
    }
    const url = (req.url || "/").split("?")[0];
    const json = (code, body) => {
      res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    if (url === "/api/system/update-status") return json(200, status.data);
    if (url === "/api/system/health") return json(503, { ok: false, updating: true });
    if (url.startsWith("/api/")) return json(503, { error: "Shortlisted is updating. Try again in a minute." });
    if (url === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(STATUS_PAGE_HTML);
  });

  return new Promise((resolve) => {
    server.once("error", (err) => {
      log.warn(`Progress page unavailable (${err.message}); continuing without it.`);
      resolve(null);
    });
    server.listen(Number(port), "127.0.0.1", () => {
      log.info(`Serving update progress on http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}

export function stopStatusServer(server) {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
    setTimeout(resolve, 2000);
  });
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/**
 * Runs a command synchronously. `extraEnv` values of `undefined` remove that variable.
 *
 * On Windows npm/npx need `shell: true`, and Node then joins arguments WITHOUT quoting them,
 * so never pass paths as npm arguments (use `cwd` instead): a path with a space such as
 * "C:\Users\John Smith\Shortlisted\web" would be split into two arguments.
 */
function runCommand(cmd, args, cwd, extraEnv = {}) {
  const env = { ...process.env };
  for (const [key, value] of Object.entries(extraEnv)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return spawnSync(cmd, args, {
    cwd,
    env,
    stdio: commandOutputFd !== null ? ["ignore", commandOutputFd, commandOutputFd] : "inherit",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
    windowsHide: true,
  });
}

function runCommandCapture(cmd, args, cwd, extraEnv = {}) {
  return spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf-8",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
    windowsHide: true,
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPidAlive(pid) {
  if (!pid || Number.isNaN(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        process.kill(pid, "SIGKILL");
      }
    }
  } catch {
    // already gone
  }
}

async function waitForPidExit(pid, log) {
  if (!pid || !isPidAlive(pid)) return;
  log.info(`Waiting for running server (PID ${pid}) to stop...`);
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) return;
    await sleep(250);
  }
  log.warn(`Server PID ${pid} still alive after 10s; forcing termination.`);
  killTree(pid);
  await sleep(500);
}

/**
 * Stops the local database host (web/scripts/db-host.ts) before files are swapped. It is a
 * detached process that outlives the server; it holds the runtime's node binary and the old
 * PGlite files open, and must close the database cleanly. A newer app would also respawn it,
 * but only after the swap. Reads <dataDir>/.shortlisted/db-host.json (see web/src/lib/db/local/paths.ts),
 * or .jobtrack/ on an install the app hasn't moved over yet. The demo workspace has its own
 * host (.shortlisted/demo/db-host.json), stopped the same way.
 */
async function stopLocalDbHost(dataDir, log) {
  await stopDbHostFrom(
    [META_DIR_NAME, LEGACY_META_DIR_NAME].map((dir) => path.join(dataDir, dir, "db-host.json")),
    "local database",
    log
  );
  await stopDbHostFrom([path.join(dataDir, META_DIR_NAME, "demo", "db-host.json")], "demo database", log);
}

async function stopDbHostFrom(infoFiles, label, log) {
  let info;
  for (const file of infoFiles) {
    try {
      info = JSON.parse(fs.readFileSync(file, "utf8"));
      if (info?.pid && isPidAlive(Number(info.pid))) break;
    } catch {
      info = undefined;
    }
  }
  if (!info) return;
  const pid = Number(info?.pid);
  if (!pid || !isPidAlive(pid) || !info.controlPort || !info.token) return;
  log.info(`Stopping the ${label} (PID ${pid})...`);
  await new Promise((resolve) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: info.controlPort,
        path: "/shutdown",
        method: "POST",
        headers: { Authorization: `Bearer ${info.token}`, "Content-Length": 0 },
        timeout: 2000,
      },
      (res) => {
        res.resume();
        res.on("end", resolve);
      }
    );
    req.on("timeout", () => req.destroy());
    req.on("error", resolve);
    req.on("close", resolve);
    req.end();
  });
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) return;
    await sleep(100);
  }
  log.warn(`${label} PID ${pid} still running after 5s; forcing termination.`);
  killTree(pid);
  await sleep(500);
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

function fetchJson(urlStr) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      urlStr,
      {
        headers: {
          "User-Agent": "Shortlisted-Updater",
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchJson(res.headers.location).then(resolve, reject);
          return;
        }
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(raw));
            } catch (err) {
              reject(err);
            }
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 200)}`));
          }
        });
      }
    );
    request.on("error", reject);
    request.setTimeout(15000, () => request.destroy(new Error("Request timed out")));
  });
}

function downloadFile(urlStr, destPath) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      urlStr,
      {
        headers: {
          "User-Agent": "Shortlisted-Updater",
          Accept: "application/octet-stream",
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          downloadFile(res.headers.location, destPath).then(resolve, reject);
          return;
        }
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          return;
        }
        const out = fs.createWriteStream(destPath);
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve(destPath)));
        out.on("error", reject);
      }
    );
    request.on("error", reject);
    request.setTimeout(60000, () => request.destroy(new Error("Download timed out")));
  });
}

/** GET a local Shortlisted endpoint; resolves to parsed JSON or null. */
function getLocalJson(port, pathname, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: "127.0.0.1", port: Number(port), path: pathname, headers: { Accept: "application/json" } },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("error", () => resolve(null));
    req.setTimeout(timeoutMs, () => req.destroy());
  });
}

/** Waits until the server on `port` reports `version` (any version when null). */
async function waitForHealthyVersion(port, version, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastSeen = null;
  while (Date.now() < deadline) {
    const res = await getLocalJson(port, "/api/system/health");
    if (res?.status === 200 && res.body?.ok) {
      lastSeen = String(res.body.version || "").replace(/^v/i, "");
      if (!version || lastSeen === version) return { ok: true, version: lastSeen };
    }
    await sleep(1500);
  }
  return { ok: false, version: lastSeen };
}

// ---------------------------------------------------------------------------
// Code updates
// ---------------------------------------------------------------------------

/**
 * Release files for this platform, in order of preference: the Shortlisted name, then the
 * JobTrack name releases published before the rename (and still publish for v3.3 updaters).
 */
export function expectedPortableAssetNames(platform = process.platform, arch = process.arch) {
  let suffix = null;
  if (platform === "win32" && arch === "x64") suffix = "win-x64";
  else if (platform === "darwin" && (arch === "arm64" || arch === "x64")) suffix = `mac-${arch}`;
  if (!suffix) return [];
  return [`Shortlisted-portable-${suffix}.zip`, `JobTrack-portable-${suffix}.zip`];
}

async function resolveUpdateTarget(opts, log, isPortable = false) {
  if (isPortable) {
    const assetNames = expectedPortableAssetNames();
    if (!assetNames.length) {
      throw new Error(`No portable release package is available for ${process.platform}-${process.arch}.`);
    }
    const releaseUrl = opts.tag
      ? `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/tags/${encodeURIComponent(opts.tag)}`
      : `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/latest`;
    const release = await fetchJson(releaseUrl);
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    const match = assetNames
      .map((name) => assets.find((a) => String(a?.name || "").toLowerCase() === name.toLowerCase()))
      .find((a) => a?.browser_download_url);
    if (!match?.browser_download_url) {
      throw new Error(`Release ${release?.tag_name || opts.tag || "latest"} does not include ${assetNames[0]} yet.`);
    }
    return {
      mode: "portable",
      ref: release.tag_name,
      tag: release.tag_name,
      portableAssetName: match.name,
      portableAssetUrl: match.browser_download_url,
    };
  }

  if (opts.channel === "main") {
    return { mode: "branch", ref: "main", tag: null };
  }
  if (opts.tag) {
    return { mode: "tag", ref: opts.tag, tag: opts.tag };
  }
  try {
    const release = await fetchJson(
      `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/latest`
    );
    if (release && release.tag_name) {
      return {
        mode: "tag",
        ref: release.tag_name,
        tag: release.tag_name,
        zipballUrl: release.zipball_url,
        tarballUrl: release.tarball_url,
      };
    }
  } catch (err) {
    log.warn(`Could not resolve latest GitHub Release (${err.message}); falling back to main branch.`);
  }
  return { mode: "branch", ref: "main", tag: null };
}

function normalizeRelPath(p) {
  return p.split(path.sep).join("/");
}

export function isPreservedPath(relPath) {
  if (!relPath) return false;
  const norm = normalizeRelPath(relPath);
  if (PRESERVED_RELATIVE_PATHS.has(norm)) return true;
  for (const prefix of PRESERVED_RELATIVE_PATHS) {
    if (norm === prefix || norm.startsWith(prefix + "/")) return true;
  }
  return false;
}

/**
 * Copies a release over the install, skipping user data. `beforeWrite(rel, existed)`
 * is called before each file is written so the caller can back it up.
 */
export function overlayExtractedFiles(srcRoot, destRoot, currentRel = "", beforeWrite = null) {
  const entries = fs.readdirSync(srcRoot, { withFileTypes: true });
  for (const entry of entries) {
    const rel = currentRel ? path.join(currentRel, entry.name) : entry.name;
    if (isPreservedPath(rel)) continue;

    const srcPath = path.join(srcRoot, entry.name);
    const destPath = path.join(destRoot, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      overlayExtractedFiles(srcPath, destPath, rel, beforeWrite);
    } else if (entry.isFile()) {
      if (beforeWrite) beforeWrite(rel, fs.existsSync(destPath));
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function gitFetch(repoRoot, stash, log) {
  const gitEnv = { GIT_TERMINAL_PROMPT: "0" };
  const hasUpstream = runCommandCapture("git", ["remote", "get-url", "upstream"], repoRoot, gitEnv);
  if (hasUpstream.status !== 0) {
    runCommand("git", ["remote", "add", "upstream", UPSTREAM_GIT_URL], repoRoot, gitEnv);
  }

  log.info("Fetching latest updates from GitHub upstream...");
  const fetchRes = runCommand("git", ["fetch", "upstream", "main", "--tags", "--quiet"], repoRoot, gitEnv);
  if (fetchRes.status !== 0) {
    throw new Error("Couldn't reach GitHub. Check your internet connection and try again.");
  }

  const statusRes = runCommandCapture("git", ["status", "--porcelain"], repoRoot, gitEnv);
  const isDirty = Boolean(statusRes.stdout && statusRes.stdout.trim().length > 0);
  if (isDirty && !stash) {
    throw new Error(
      "Shortlisted's files have local edits. Choose 'Set my edits aside and update', or commit them first."
    );
  }
  return isDirty;
}

function gitApply(repoRoot, target, stashNeeded, log) {
  const gitEnv = { GIT_TERMINAL_PROMPT: "0" };
  if (stashNeeded) {
    log.info("Stashing uncommitted local changes before updating...");
    const stashRes = runCommand(
      "git",
      ["stash", "push", "-u", "-m", `Shortlisted auto-stash ${new Date().toISOString()}`],
      repoRoot,
      gitEnv
    );
    if (stashRes.status !== 0) throw new Error("Couldn't set your local edits aside (git stash failed).");
  }

  if (target.mode === "tag" && target.tag) {
    log.info(`Updating Git checkout to release ${target.tag}...`);
    const ffTag = runCommand("git", ["merge", "--ff-only", target.tag], repoRoot, gitEnv);
    if (ffTag.status !== 0) {
      const checkoutRes = runCommand("git", ["checkout", "--detach", target.tag], repoRoot, gitEnv);
      if (checkoutRes.status !== 0) {
        throw new Error(`Couldn't switch to release ${target.tag}.`);
      }
    }
  } else {
    log.info("Fast-forwarding local branch to upstream/main...");
    const ffMain = runCommand("git", ["merge", "--ff-only", "upstream/main"], repoRoot, gitEnv);
    if (ffMain.status !== 0) {
      throw new Error(
        "Your copy has its own commits that aren't on GitHub, so it can't be updated automatically."
      );
    }
  }
}

async function downloadArchive(target, log) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-archive-"));
  const isWin = process.platform === "win32";
  const archiveUrl = target.tag
    ? isWin
      ? target.zipballUrl || `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/archive/refs/tags/${target.tag}.zip`
      : target.tarballUrl || `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/archive/refs/tags/${target.tag}.tar.gz`
    : isWin
    ? `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/archive/refs/heads/main.zip`
    : `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/archive/refs/heads/main.tar.gz`;

  const archiveFile = path.join(workDir, isWin ? "release.zip" : "release.tar.gz");
  const extractDir = path.join(workDir, "extracted");
  fs.mkdirSync(extractDir, { recursive: true });

  try {
    log.info(`Downloading ${target.tag || "latest"} archive...`);
    await downloadFile(archiveUrl, archiveFile);
  } catch (err) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error(`Couldn't download the update (${err.message}). Check your internet connection.`);
  }

  log.info("Extracting archive...");
  const extracted = isWin
    ? runCommand(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          `Expand-Archive -Path '${archiveFile.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        workDir
      )
    : runCommand("tar", ["-xzf", archiveFile, "-C", extractDir], workDir);
  if (extracted.status !== 0) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("The downloaded update couldn't be unpacked.");
  }

  const topDirs = fs.readdirSync(extractDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (topDirs.length === 0) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("The downloaded update was empty.");
  }
  return { workDir, root: path.join(extractDir, topDirs[0].name) };
}

async function downloadPortableAsset(target, log) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-portable-"));
  const archiveFile = path.join(workDir, target.portableAssetName || "portable.zip");
  const extractDir = path.join(workDir, "extracted");
  fs.mkdirSync(extractDir, { recursive: true });

  try {
    log.info(`Downloading ${target.portableAssetName}...`);
    await downloadFile(target.portableAssetUrl, archiveFile);
  } catch (err) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error(`Couldn't download the update (${err.message}). Check your internet connection.`);
  }

  log.info("Extracting portable package...");
  const isWin = process.platform === "win32";
  const extracted = isWin
    ? runCommand(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          `Expand-Archive -Path '${archiveFile.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        workDir
      )
    : process.platform === "darwin"
    ? runCommand("ditto", ["-xk", archiveFile, extractDir], workDir)
    : runCommand("unzip", ["-q", archiveFile, "-d", extractDir], workDir);

  if (extracted.status !== 0) {
    fs.rmSync(workDir, { recursive: true, force: true });
    throw new Error("The downloaded portable package couldn't be unpacked.");
  }

  // Handle either flat layout (app/ at root) or single nested top-level folder
  let root = extractDir;
  if (!fs.existsSync(path.join(extractDir, "app", "web", "server.js"))) {
    const dirs = fs.readdirSync(extractDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (dirs.length === 1 && fs.existsSync(path.join(extractDir, dirs[0].name, "app", "web", "server.js"))) {
      root = path.join(extractDir, dirs[0].name);
    } else {
      fs.rmSync(workDir, { recursive: true, force: true });
      throw new Error("The portable package layout was invalid (missing app/web/server.js).");
    }
  }
  return { workDir, root };
}

/**
 * renameSync that waits out Windows file locks. Right after the server exits, its
 * node.exe, the launcher and antivirus scanners can hold the folder for a moment,
 * and renaming a folder with an open file fails with EPERM/EBUSY/EACCES.
 */
function renameWithRetry(from, to, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      const retryable = ["EPERM", "EBUSY", "EACCES"].includes(err?.code);
      if (!retryable || Date.now() > deadline) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

export function createPortableSnapshot(portableRoot, dataDir, log) {
  const rollbackDir = path.join(dataDir, META_DIR_NAME, "rollback-portable");
  fs.rmSync(rollbackDir, { recursive: true, force: true });
  fs.mkdirSync(rollbackDir, { recursive: true });
  const managed = [
    "app",
    "runtime",
    "scripts",
    "assets",
    PORTABLE_MARKER,
    LEGACY_PORTABLE_MARKER,
    "Shortlisted.bat",
    "Shortlisted.command",
    "JobTrack.bat",
    "JobTrack.command",
  ];
  const movedItems = [];

  return {
    apply(extractedRoot) {
      for (const name of managed) {
        const dest = path.join(portableRoot, name);
        if (fs.existsSync(dest)) {
          const backup = path.join(rollbackDir, name);
          renameWithRetry(dest, backup);
          movedItems.push({ name, hadExisting: true });
        } else if (fs.existsSync(path.join(extractedRoot, name))) {
          movedItems.push({ name, hadExisting: false });
        }
      }

      for (const name of managed) {
        const src = path.join(extractedRoot, name);
        if (!fs.existsSync(src)) continue;
        const dest = path.join(portableRoot, name);
        fs.cpSync(src, dest, { recursive: true, force: true });
        const isLauncher = name.endsWith(".command");
        if (process.platform !== "win32" && (isLauncher || name === "runtime")) {
          if (isLauncher && fs.existsSync(dest)) fs.chmodSync(dest, 0o755);
          const nodeBin = path.join(portableRoot, "runtime", "node");
          if (fs.existsSync(nodeBin)) fs.chmodSync(nodeBin, 0o755);
        }
      }
    },
    restore() {
      let ok = true;
      for (const item of movedItems) {
        const dest = path.join(portableRoot, item.name);
        try {
          fs.rmSync(dest, { recursive: true, force: true });
          if (item.hadExisting) {
            renameWithRetry(path.join(rollbackDir, item.name), dest);
          }
        } catch (err) {
          log.error(`Couldn't restore ${item.name}: ${err.message}`);
          ok = false;
        }
      }
      return ok;
    },
    discard() {
      fs.rmSync(rollbackDir, { recursive: true, force: true });
    },
  };
}

function readVersionFrom(dir) {
  for (const candidate of [
    path.join(dir, "package.json"),
    path.join(dir, "web", "package.json"),
    path.join(dir, "app", "package.json"),
    path.join(dir, "app", "web", "package.json"),
  ]) {
    if (fs.existsSync(candidate)) {
      try {
        const data = JSON.parse(fs.readFileSync(candidate, "utf-8"));
        if (data.version) return String(data.version).trim().replace(/^v/i, "");
      } catch {
        // ignore
      }
    }
  }
  return "0.0.0";
}

function readInstalledVersion(repoRoot) {
  return readVersionFrom(repoRoot);
}

// ---------------------------------------------------------------------------
// Snapshot & rollback
// ---------------------------------------------------------------------------

/**
 * Remembers how the install looked before the update so any failure can put it
 * back: the Git commit (or a copy of every file a ZIP update overwrites), the
 * installed dependency set, and the working production build.
 */
export function createSnapshot(repoRoot, hasGit, log) {
  const rollbackDir = path.join(repoRoot, META_DIR_NAME, "rollback");
  const codeBackupDir = path.join(rollbackDir, "code");
  const nextBackupDir = path.join(rollbackDir, "next");
  const webDir = path.join(repoRoot, "web");
  const nextDir = path.join(webDir, ".next");
  const lockMarker = path.join(webDir, ".installed-lock-hash");

  fs.rmSync(rollbackDir, { recursive: true, force: true });
  fs.mkdirSync(codeBackupDir, { recursive: true });

  const state = {
    codeChanged: false,
    gitHead: null,
    gitBranch: null,
    createdFiles: [],
    backedUpFiles: [],
    lockMarker: fs.existsSync(lockMarker) ? fs.readFileSync(lockMarker, "utf-8").trim() : null,
    nextMoved: false,
    rebuildOnRestore: false,
  };

  if (hasGit) {
    const head = runCommandCapture("git", ["rev-parse", "HEAD"], repoRoot);
    state.gitHead = head.status === 0 ? head.stdout.trim() : null;
    const branch = runCommandCapture("git", ["symbolic-ref", "--short", "-q", "HEAD"], repoRoot);
    state.gitBranch = branch.status === 0 ? branch.stdout.trim() || null : null;
  }

  return {
    markCodeChanged() {
      state.codeChanged = true;
    },
    /** For ZIP installs: back up a file before the overlay replaces it. */
    beforeWrite(rel, existed) {
      state.codeChanged = true;
      if (!existed) {
        state.createdFiles.push(rel);
        return;
      }
      const dest = path.join(codeBackupDir, rel);
      if (fs.existsSync(dest)) return;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(repoRoot, rel), dest);
      state.backedUpFiles.push(rel);
    },
    /** Moves the working build aside so a failed build can't destroy it. */
    setBuildAside() {
      if (!fs.existsSync(nextDir)) return;
      try {
        fs.rmSync(nextBackupDir, { recursive: true, force: true });
        fs.renameSync(nextDir, nextBackupDir);
        state.nextMoved = true;
      } catch (err) {
        log.warn(`Couldn't set the previous build aside (${err.message}); a rollback will rebuild it.`);
        state.rebuildOnRestore = true;
      }
    },
    /** Puts everything back. Returns true when the old version is ready to start. */
    restore() {
      let ok = true;

      if (state.codeChanged) {
        if (state.gitHead) {
          log.info(`Restoring code to ${state.gitHead.slice(0, 7)}...`);
          const res = state.gitBranch
            ? runCommand("git", ["checkout", "-f", state.gitBranch], repoRoot).status === 0 &&
              runCommand("git", ["reset", "--hard", state.gitHead], repoRoot).status === 0
            : runCommand("git", ["checkout", "-f", "--detach", state.gitHead], repoRoot).status === 0;
          if (!res) {
            log.error("Couldn't restore the previous code with git.");
            ok = false;
          }
        } else {
          log.info(`Restoring ${state.backedUpFiles.length} file(s) and removing ${state.createdFiles.length} new file(s)...`);
          for (const rel of state.backedUpFiles) {
            try {
              fs.copyFileSync(path.join(codeBackupDir, rel), path.join(repoRoot, rel));
            } catch (err) {
              log.error(`Couldn't restore ${rel}: ${err.message}`);
              ok = false;
            }
          }
          for (const rel of state.createdFiles) {
            fs.rmSync(path.join(repoRoot, rel), { force: true });
          }
        }

        // Dependencies: reinstall when the update changed them.
        const currentHash = getLockHash(webDir);
        const installed = fs.existsSync(lockMarker) ? fs.readFileSync(lockMarker, "utf-8").trim() : null;
        if (currentHash && installed !== currentHash) {
          log.info("Restoring previous dependencies (npm install)...");
          const res = runCommand("npm", ["install", "--include=dev"], webDir, { NODE_ENV: undefined });
          if (res.status === 0) fs.writeFileSync(lockMarker, currentHash, "utf-8");
          else {
            log.error("Couldn't restore previous dependencies.");
            ok = false;
          }
        }
      }

      // Build: put the previous one back, or rebuild it.
      if (state.nextMoved) {
        fs.rmSync(nextDir, { recursive: true, force: true });
        try {
          fs.renameSync(nextBackupDir, nextDir);
        } catch (err) {
          log.error(`Couldn't restore the previous build: ${err.message}`);
          state.rebuildOnRestore = true;
        }
      }
      if (state.rebuildOnRestore && state.codeChanged) {
        log.info("Rebuilding the previous version...");
        const res = runCommand("npm", ["run", "build"], webDir);
        if (res.status === 0) {
          fs.writeFileSync(path.join(nextDir, BUILD_VERSION_MARKER), readInstalledVersion(repoRoot), "utf-8");
        } else {
          log.error("Couldn't rebuild the previous version.");
          ok = false;
        }
      }

      return ok;
    },
    discard() {
      fs.rmSync(rollbackDir, { recursive: true, force: true });
    },
  };
}

// ---------------------------------------------------------------------------
// Dependencies, build and server
// ---------------------------------------------------------------------------

function getLockHash(webDir) {
  const lockPath = path.join(webDir, "package-lock.json");
  if (!fs.existsSync(lockPath)) return null;
  const buf = fs.readFileSync(lockPath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/** Self-healing npm install keyed on package-lock.json. Returns true if it ran. */
function ensureDependencies(repoRoot, log) {
  const webDir = path.join(repoRoot, "web");
  if (!fs.existsSync(path.join(webDir, "package.json"))) {
    throw new Error(`Invalid Shortlisted directory: ${webDir} not found.`);
  }
  const currentLockHash = getLockHash(webDir);
  const lockMarker = path.join(webDir, ".installed-lock-hash");
  const recordedLockHash = fs.existsSync(lockMarker) ? fs.readFileSync(lockMarker, "utf-8").trim() : null;
  const hasNodeModules = fs.existsSync(path.join(webDir, "node_modules"));

  if (hasNodeModules && currentLockHash && currentLockHash === recordedLockHash) return false;

  log.info("Installing/updating dependencies (npm install)...");
  // The updater inherits NODE_ENV=production from `next start`; npm would then skip and prune
  // devDependencies (tailwind, typescript, tsx), breaking the build and every worker script.
  const installRes = runCommand("npm", ["install", "--include=dev"], webDir, { NODE_ENV: undefined });
  if (installRes.status !== 0) {
    throw new Error("Installing packages failed (npm install).");
  }
  if (currentLockHash) fs.writeFileSync(lockMarker, currentLockHash, "utf-8");
  return true;
}

function needsBuild(repoRoot, forceBuild) {
  const webDir = path.join(repoRoot, "web");
  const currentVersion = readInstalledVersion(repoRoot);
  const recorded =
    [BUILD_VERSION_MARKER, LEGACY_BUILD_VERSION_MARKER]
      .map((name) => path.join(webDir, ".next", name))
      .filter((file) => fs.existsSync(file))
      .map((file) => fs.readFileSync(file, "utf-8").trim())[0] ?? null;
  return forceBuild || !fs.existsSync(path.join(webDir, ".next", "BUILD_ID")) || recorded !== currentVersion;
}

function runBuild(repoRoot, log) {
  const webDir = path.join(repoRoot, "web");
  const currentVersion = readInstalledVersion(repoRoot);
  log.info(`Building Shortlisted v${currentVersion} for fast local startup...`);
  const buildRes = runCommand("npm", ["run", "build"], webDir);
  if (buildRes.status !== 0) {
    throw new Error("Building the new version failed (npm run build).");
  }
  fs.mkdirSync(path.join(webDir, ".next"), { recursive: true });
  fs.writeFileSync(path.join(webDir, ".next", BUILD_VERSION_MARKER), currentVersion, "utf-8");
}

/** Kept for start.bat / launch-helper (--build-only). */
function ensureDependenciesAndBuild(repoRoot, forceBuild, log) {
  ensureDependencies(repoRoot, log);
  if (needsBuild(repoRoot, forceBuild)) runBuild(repoRoot, log);
}

function restartServer(repoRoot, port, log, dataDir = repoRoot) {
  const logDir = path.join(dataDir, META_DIR_NAME);
  fs.mkdirSync(logDir, { recursive: true });
  const outFd = fs.openSync(path.join(logDir, "server.log"), "a");

  const portableServer = path.join(repoRoot, "app", "web", "server.js");
  const portableNode = path.join(
    repoRoot,
    "runtime",
    process.platform === "win32" ? "node.exe" : "node"
  );
  if (fs.existsSync(portableServer) && fs.existsSync(portableNode)) {
    log.info(`Starting portable Shortlisted server on port ${port}...`);
    const child = spawn(portableNode, [portableServer], {
      cwd: path.join(repoRoot, "app", "web"),
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOSTNAME: "127.0.0.1",
        SHORTLISTED_PACKAGED: "portable",
        SHORTLISTED_RUNTIME_DIR: path.join(repoRoot, "app"),
        SHORTLISTED_DATA_DIR: dataDir,
      },
      detached: true,
      stdio: ["ignore", outFd, outFd],
      windowsHide: true,
    });
    child.unref();
    return child.pid;
  }

  const webDir = path.join(repoRoot, "web");
  const hasBuild = fs.existsSync(path.join(webDir, ".next", "BUILD_ID"));
  const scriptName = hasBuild ? "start" : "dev";

  log.info(`Starting Shortlisted server (${scriptName}) on port ${port}...`);
  const child = spawn("npm", ["run", scriptName], {
    cwd: webDir,
    env: { ...process.env, PORT: String(port) },
    detached: true,
    stdio: ["ignore", outFd, outFd],
    shell: process.platform === "win32",
    windowsHide: true,
  });
  child.unref();
  return child.pid;
}

function freeDiskBytes(dir) {
  try {
    if (typeof fs.statfsSync !== "function") return null;
    const s = fs.statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

class StepError extends Error {
  constructor(step, message) {
    super(message);
    this.step = step;
  }
}

async function runBuildOnly(opts) {
  const log = createLogger(opts.repoRoot, false);
  try {
    if (opts.waitPid) await waitForPidExit(opts.waitPid, log);
    ensureDependenciesAndBuild(opts.repoRoot, false, log);
    log.info("Update & build check complete.");
  } catch (err) {
    log.error(err?.message || String(err));
    process.exitCode = 1;
  }
}

async function runUpdate(opts) {
  const isPortable =
    opts.portable ||
    fs.existsSync(path.join(opts.repoRoot, PORTABLE_MARKER)) ||
    fs.existsSync(path.join(opts.repoRoot, LEGACY_PORTABLE_MARKER));
  const dataDir = opts.dataDir || opts.repoRoot;
  const log = createLogger(dataDir, true);
  commandOutputFd = log.fd;
  const interactive = opts.restart;
  const report = createReporter(!interactive);
  const from = readInstalledVersion(opts.repoRoot);
  const status = createStatus(dataDir, { id: opts.updateId, from, interactive });
  const tagVersion = opts.tag ? opts.tag.replace(/^v/i, "") : null;
  status.data.to = tagVersion;
  status.save();

  let statusServer = null;
  let newServerPid = null;
  let snapshot = null;
  let current = "download";

  const begin = (id, detail) => {
    current = id;
    status.setStep(id, "active", detail);
    report.start(id, detail);
  };
  const done = (id, detail = null) => {
    status.setStep(id, "done", detail);
    report.end(id, "✓", detail);
  };
  const skip = (id, detail) => {
    status.setStep(id, "skipped", detail);
    report.end(id, "–", detail);
  };

  report.header(from, tagVersion);

  try {
    if (opts.waitPid) await waitForPidExit(opts.waitPid, log);
    await stopLocalDbHost(dataDir, log);
    if (interactive) statusServer = await startStatusServer(opts.port, status, log);

    // 1. Download
    begin("download");
    const free = freeDiskBytes(opts.repoRoot);
    if (free !== null && free < MIN_FREE_BYTES) {
      throw new StepError(
        "download",
        `Not enough free disk space: ${Math.round(free / 1024 / 1024)} MB free, about 1 GB needed.`
      );
    }
    const target = await resolveUpdateTarget(opts, log, isPortable);
    if (!status.data.to && target.tag) status.data.to = target.tag.replace(/^v/i, "");
    const hasGit =
      !isPortable &&
      fs.existsSync(path.join(opts.repoRoot, ".git")) &&
      runCommandCapture("git", ["--version"], opts.repoRoot).status === 0;
    let stashNeeded = false;
    let archive = null;
    try {
      if (isPortable) archive = await downloadPortableAsset(target, log);
      else if (hasGit) stashNeeded = gitFetch(opts.repoRoot, opts.stash, log);
      else archive = await downloadArchive(target, log);
    } catch (err) {
      throw new StepError("download", err.message);
    }
    if (archive) {
      const incoming = readVersionFrom(archive.root);
      if (incoming !== "0.0.0") status.data.to = incoming;
    }
    done("download");

    // 2. Install (apply code + packages)
    begin("install");
    if (isPortable) {
      snapshot = createPortableSnapshot(opts.repoRoot, dataDir, log);
      try {
        log.info("Installing updated portable runtime...");
        snapshot.apply(archive.root);
      } catch (err) {
        throw new StepError("install", err.message);
      } finally {
        fs.rmSync(archive.workDir, { recursive: true, force: true });
      }
      status.data.to = readInstalledVersion(opts.repoRoot);
      status.save();
      done("install");

      // 3. Build (skipped for prebuilt portable packages)
      skip("build", "Prebuilt release");
    } else {
      snapshot = createSnapshot(opts.repoRoot, hasGit, log);
      try {
        if (hasGit) {
          snapshot.markCodeChanged();
          gitApply(opts.repoRoot, target, stashNeeded, log);
        } else {
          log.info("Applying update while preserving .env.local, resumes, and user data...");
          try {
            overlayExtractedFiles(archive.root, opts.repoRoot, "", (rel, existed) => snapshot.beforeWrite(rel, existed));
          } finally {
            fs.rmSync(archive.workDir, { recursive: true, force: true });
          }
          if (process.platform !== "win32") {
            for (const shName of ["start.sh", "install.sh", "update.sh"]) {
              const shPath = path.join(opts.repoRoot, shName);
              if (fs.existsSync(shPath)) fs.chmodSync(shPath, 0o755);
            }
          }
        }
        status.data.to = readInstalledVersion(opts.repoRoot);
        status.save();
        ensureDependencies(opts.repoRoot, log);
      } catch (err) {
        throw new StepError("install", err.message);
      }
      done("install");

      // 3. Build
      begin("build", "About a minute");
      try {
        snapshot.setBuildAside();
        runBuild(opts.repoRoot, log);
      } catch (err) {
        throw new StepError("build", err.message);
      }
      done("build");
    }

    // 4. Restart + 5. Database (in-app only)
    if (interactive) {
      begin("restart");
      await stopStatusServer(statusServer);
      statusServer = null;
      newServerPid = restartServer(opts.repoRoot, opts.port, log, dataDir);
      const health = await waitForHealthyVersion(opts.port, status.data.to, HEALTH_TIMEOUT_MS);
      if (!health.ok) {
        throw new StepError(
          "restart",
          health.version
            ? `Shortlisted restarted on v${health.version} instead of v${status.data.to}.`
            : `The new version didn't start within ${HEALTH_TIMEOUT_MS / 1000} seconds.`
        );
      }
      done("restart");

      begin("database");
      // The app applies pending migrations on startup, before it answers; this confirms it.
      const schema = await getLocalJson(opts.port, "/api/system/schema-status", 15000);
      const body = schema?.body;
      if (!body || body.state === "unreachable") {
        status.setStep("database", "warning", "Couldn't check the database. Shortlisted will tell you if it needs anything.");
      } else if (body.state === "not_configured") {
        skip("database", "No database connected yet");
      } else if (body.hasPendingMigrations) {
        status.setStep(
          "database",
          "warning",
          `${body.pendingMigrations?.length || 1} database change(s) need one click. Follow the database note in Shortlisted.`
        );
      } else {
        done("database", "Up to date");
      }
    } else {
      skip("restart", "Open Shortlisted from your shortcut");
      skip("database", "Updates itself when Shortlisted starts");
    }

    snapshot.discard();
    status.data.state = "succeeded";
    status.data.step = null;
    status.data.finishedAt = new Date().toISOString();
    status.save();
    log.info(`Updated v${from} → v${status.data.to}.`);
    log.info("Update & build check complete.");
    report.line(`\n  Shortlisted v${status.data.to} is ready.${interactive ? "" : " Open it from your desktop shortcut."}\n`);
  } catch (err) {
    const step = err instanceof StepError ? err.step : current;
    const message = err?.message || String(err);
    log.error(`${step}: ${message}`);
    status.setStep(step, "failed", message);
    report.end(step, "✗", "");

    // Roll back to the version that was running.
    if (newServerPid) killTree(newServerPid);
    let restored = true;
    if (snapshot) {
      log.info("Rolling back to the previous version...");
      try {
        restored = snapshot.restore();
      } catch (restoreErr) {
        log.error(`Rollback failed: ${restoreErr?.message || restoreErr}`);
        restored = false;
      }
    }

    if (interactive) {
      await stopStatusServer(statusServer);
      statusServer = null;
      try {
        restartServer(opts.repoRoot, opts.port, log, dataDir);
        await waitForHealthyVersion(opts.port, null, HEALTH_TIMEOUT_MS);
      } catch (restartErr) {
        log.error(`Couldn't restart Shortlisted: ${restartErr?.message || restartErr}`);
      }
    }
    if (restored && snapshot) snapshot.discard();

    status.data.state = restored ? "rolled-back" : "failed";
    status.data.step = step;
    status.data.message = restored
      ? `The update didn't apply. You're still on v${from}, and nothing was lost.`
      : `The update didn't apply, and Shortlisted couldn't fully undo it. See the details below or run update again.`;
    status.data.logTail = log.tail(30);
    status.data.finishedAt = new Date().toISOString();
    status.save();

    report.line(`\n  ${status.data.message}`);
    report.line(`  What went wrong: ${message}`);
    report.line(`  Full details: ${log.logPath}\n`);
    process.exitCode = 1;
  } finally {
    await stopStatusServer(statusServer);
    commandOutputFd = null;
    log.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    if (opts.buildOnly) await runBuildOnly(opts);
    else await runUpdate(opts);
  } finally {
    if (opts.cleanupSelf) {
      try {
        const selfPath = fileURLToPath(import.meta.url);
        if (selfPath.startsWith(os.tmpdir()) && fs.existsSync(selfPath)) {
          fs.unlinkSync(selfPath);
        }
      } catch {
        // ignore
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Progress page served while Shortlisted is down (self-contained: no app assets).
// ---------------------------------------------------------------------------

const STATUS_PAGE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Updating Shortlisted</title>
<style>
:root{--bg:#f7f8f7;--card:#fff;--fg:#17201c;--muted:#5d6b64;--line:#e2e7e4;--primary:#11845b;--soft:#e4f4ec;--warn:#a86b00;--warnsoft:#fdf3df;--bad:#c2410c;--badsoft:#fdece4}
@media (prefers-color-scheme:dark){:root{--bg:#141a17;--card:#1b231f;--fg:#e9efeb;--muted:#9aa8a1;--line:#2a3530;--primary:#3fbf8a;--soft:#183126;--warn:#f0b54a;--warnsoft:#33280f;--bad:#f08a5d;--badsoft:#38201a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:24px}
.card{width:100%;max-width:420px;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:28px}
h1{font-size:20px;margin:0 0 4px;letter-spacing:-.01em}p{margin:0;color:var(--muted)}
ol{list-style:none;margin:22px 0 0;padding:0;display:grid;gap:12px}
li{display:flex;gap:12px;align-items:flex-start}.dot{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;font-size:12px;font-weight:700;margin-top:1px}
.active .dot{border-color:var(--primary);border-top-color:transparent;animation:spin 1s linear infinite}.done .dot{background:var(--primary);border-color:var(--primary);color:var(--card)}
.warning .dot{background:var(--warn);border-color:var(--warn);color:var(--card)}.failed .dot{background:var(--bad);border-color:var(--bad);color:var(--card)}.skipped .dot{opacity:.5}
.label{font-weight:600}.pending .label,.skipped .label{color:var(--muted)}.detail{font-size:13px;color:var(--muted)}
.note{margin-top:22px;padding:12px 14px;border-radius:14px;font-size:14px;background:var(--soft)}.note.bad{background:var(--badsoft)}
a.btn{display:inline-block;margin-top:14px;padding:9px 18px;border-radius:999px;background:var(--primary);color:var(--card);text-decoration:none;font-weight:600;font-size:14px}
@keyframes spin{to{transform:rotate(360deg)}}
</style></head><body><main class="card">
<h1 id="title">Updating Shortlisted</h1><p id="sub">This usually takes about a minute. Keep this tab open.</p>
<ol id="steps"></ol><div id="end"></div>
</main><script>
var done=false;
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function mark(s){return s==="done"?"\\u2713":s==="failed"?"\\u2715":s==="warning"?"!":s==="skipped"?"\\u2013":""}
function render(d){
  document.getElementById("title").textContent=d.to?"Updating to v"+d.to:"Updating Shortlisted";
  document.getElementById("steps").innerHTML=d.steps.map(function(s){return '<li class="'+s.state+'"><span class="dot">'+mark(s.state)+'</span><span><span class="label">'+esc(s.label)+'</span>'+(s.detail?'<br><span class="detail">'+esc(s.detail)+'</span>':'')+'</span></li>'}).join("");
  var end=document.getElementById("end");
  if(d.state==="succeeded"){done=true;end.innerHTML='<div class="note">All done. Opening Shortlisted\\u2026</div>';setTimeout(function(){location.href="/whats-new?updated=1"},1200)}
  else if(d.state==="rolled-back"||d.state==="failed"){done=true;document.getElementById("sub").textContent="";end.innerHTML='<div class="note bad">'+esc(d.message)+'</div><a class="btn" href="/whats-new">Back to Shortlisted</a>'}
}
function poll(){if(done)return;fetch("/api/system/update-status",{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&d.steps)render(d)}).catch(function(){}).then(function(){if(!done)setTimeout(poll,1200)})}
poll();
</script></body></html>`;

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main();
}
