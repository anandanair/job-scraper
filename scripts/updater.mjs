#!/usr/bin/env node
/**
 * JobTrack Unified Self-Updater & Build Guard
 *
 * Zero-dependency ESM script that handles:
 *  - Waiting for a running server PID to release Windows file locks
 *  - Updating local files via Git (tag/branch fast-forward) OR GitHub Release archive overlay (ZIP installs)
 *  - Self-healing npm dependencies via package-lock.json SHA-256 hash tracking
 *  - Pre-building Next.js production bundle (next build) with version marker
 *  - Restarting the production server cleanly when triggered from the Web UI
 */

import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import https from "https";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath, pathToFileURL } from "url";

const UPSTREAM_OWNER = "anandanair";
const UPSTREAM_REPO = "job-scraper";
const UPSTREAM_GIT_URL = `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}.git`;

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
  ".jobtrack",
  ".git",
  "customized_resumes",
]);

function parseArgs(argv) {
  const opts = {
    repoRoot: process.cwd(),
    waitPid: null,
    tag: null,
    channel: null,
    port: "3000",
    buildOnly: false,
    stash: false,
    restart: false,
    cleanupSelf: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--repo-root" && argv[i + 1]) opts.repoRoot = path.resolve(argv[++i]);
    else if (arg === "--wait-pid" && argv[i + 1]) opts.waitPid = parseInt(argv[++i], 10);
    else if (arg === "--tag" && argv[i + 1]) opts.tag = argv[++i];
    else if (arg === "--channel" && argv[i + 1]) opts.channel = argv[++i];
    else if (arg === "--port" && argv[i + 1]) opts.port = argv[++i];
    else if (arg === "--build-only") opts.buildOnly = true;
    else if (arg === "--stash") opts.stash = true;
    else if (arg === "--restart") opts.restart = true;
    else if (arg === "--cleanup-self") opts.cleanupSelf = true;
  }

  return opts;
}

function createLogger(repoRoot, writeLogFile) {
  const logDir = path.join(repoRoot, ".jobtrack");
  const logPath = path.join(logDir, "last-update.log");
  if (writeLogFile) {
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(logPath, `=== JobTrack Updater Started ${new Date().toISOString()} ===\n`, "utf-8");
  }

  return {
    info(msg) {
      const line = `[JobTrack] ${msg}`;
      console.log(line);
      if (writeLogFile) fs.appendFileSync(logPath, line + "\n");
    },
    warn(msg) {
      const line = `[JobTrack][WARN] ${msg}`;
      console.warn(line);
      if (writeLogFile) fs.appendFileSync(logPath, line + "\n");
    },
    error(msg) {
      const line = `[JobTrack][ERROR] ${msg}`;
      console.error(line);
      if (writeLogFile) fs.appendFileSync(logPath, line + "\n");
    },
  };
}

/**
 * Runs a command synchronously. `extraEnv` values of `undefined` remove that variable.
 *
 * On Windows npm/npx need `shell: true`, and Node then joins arguments WITHOUT quoting them,
 * so never pass paths as npm arguments (use `cwd` instead): a path with a space such as
 * "C:\Users\John Smith\JobTrack\web" would be split into two arguments.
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
    stdio: "inherit",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
  });
}

function runCommandCapture(cmd, args, cwd, extraEnv = {}) {
  return spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf-8",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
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

async function waitForPidExit(pid, log) {
  if (!pid || !isPidAlive(pid)) return;
  log.info(`Waiting for running server (PID ${pid}) to stop...`);
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) return;
    await sleep(250);
  }
  log.warn(`Server PID ${pid} still alive after 10s; forcing termination.`);
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(pid, "SIGKILL");
    }
    await sleep(500);
  } catch {
    // ignore
  }
}

function fetchJson(urlStr) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      urlStr,
      {
        headers: {
          "User-Agent": "JobTrack-Updater",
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
          "User-Agent": "JobTrack-Updater",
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

async function resolveUpdateTarget(opts, log) {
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

export function overlayExtractedFiles(srcRoot, destRoot, currentRel = "") {
  const entries = fs.readdirSync(srcRoot, { withFileTypes: true });
  for (const entry of entries) {
    const rel = currentRel ? path.join(currentRel, entry.name) : entry.name;
    if (isPreservedPath(rel)) continue;

    const srcPath = path.join(srcRoot, entry.name);
    const destPath = path.join(destRoot, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      overlayExtractedFiles(srcPath, destPath, rel);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function applyGitUpdate(repoRoot, target, stash, log) {
  const gitEnv = { GIT_TERMINAL_PROMPT: "0" };

  const hasUpstream = runCommandCapture("git", ["remote", "get-url", "upstream"], repoRoot, gitEnv);
  if (hasUpstream.status !== 0) {
    runCommand("git", ["remote", "add", "upstream", UPSTREAM_GIT_URL], repoRoot, gitEnv);
  }

  log.info("Fetching latest updates from GitHub upstream...");
  const fetchRes = runCommand("git", ["fetch", "upstream", "main", "--tags", "--quiet"], repoRoot, gitEnv);
  if (fetchRes.status !== 0) {
    throw new Error("Could not fetch from GitHub upstream. Check your internet connection.");
  }

  const statusRes = runCommandCapture("git", ["status", "--porcelain"], repoRoot, gitEnv);
  const isDirty = Boolean(statusRes.stdout && statusRes.stdout.trim().length > 0);

  if (isDirty) {
    if (stash) {
      log.info("Stashing uncommitted local changes before updating...");
      const stashRes = runCommand(
        "git",
        ["stash", "push", "-u", "-m", `JobTrack auto-stash ${new Date().toISOString()}`],
        repoRoot,
        gitEnv
      );
      if (stashRes.status !== 0) {
        throw new Error("Failed to stash local changes.");
      }
    } else {
      throw new Error(
        "Uncommitted local changes detected. Commit/stash them first, or choose 'Stash local changes & update'."
      );
    }
  }

  if (target.mode === "tag" && target.tag) {
    log.info(`Updating Git checkout to release ${target.tag}...`);
    // Ensure we stay on main or switch/fast-forward cleanly when possible; otherwise checkout detached tag
    const ffTag = runCommand("git", ["merge", "--ff-only", target.tag], repoRoot, gitEnv);
    if (ffTag.status !== 0) {
      const checkoutRes = runCommand("git", ["checkout", "--detach", target.tag], repoRoot, gitEnv);
      if (checkoutRes.status !== 0) {
        throw new Error(`Could not switch local repository to release ${target.tag}.`);
      }
    }
  } else {
    log.info("Fast-forwarding local branch to upstream/main...");
    const ffMain = runCommand("git", ["merge", "--ff-only", "upstream/main"], repoRoot, gitEnv);
    if (ffMain.status !== 0) {
      throw new Error(
        "Local branch has diverged from upstream/main. Run 'git reset --hard upstream/main' if you want to discard local commits."
      );
    }
  }
}

async function applyArchiveUpdate(repoRoot, target, log) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "jobtrack-archive-"));
  try {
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

    log.info(`Downloading ${target.tag || "latest"} archive...`);
    await downloadFile(archiveUrl, archiveFile);

    log.info("Extracting archive...");
    if (isWin) {
      const expand = runCommand(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          `Expand-Archive -Path '${archiveFile.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        workDir
      );
      if (expand.status !== 0) throw new Error("Failed to extract downloaded ZIP archive.");
    } else {
      const untar = runCommand("tar", ["-xzf", archiveFile, "-C", extractDir], workDir);
      if (untar.status !== 0) throw new Error("Failed to extract downloaded tar.gz archive.");
    }

    const topDirs = fs
      .readdirSync(extractDir, { withFileTypes: true })
      .filter((d) => d.isDirectory());
    if (topDirs.length === 0) {
      throw new Error("Downloaded archive was empty.");
    }

    const extractedRoot = path.join(extractDir, topDirs[0].name);
    log.info("Applying update while preserving .env.local, resumes, and user data...");
    overlayExtractedFiles(extractedRoot, repoRoot);

    if (process.platform !== "win32") {
      for (const shName of ["start.sh", "install.sh", "update.sh"]) {
        const shPath = path.join(repoRoot, shName);
        if (fs.existsSync(shPath)) {
          fs.chmodSync(shPath, 0o755);
        }
      }
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

function getLockHash(webDir) {
  const lockPath = path.join(webDir, "package-lock.json");
  if (!fs.existsSync(lockPath)) return null;
  const buf = fs.readFileSync(lockPath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function readInstalledVersion(repoRoot) {
  for (const candidate of [path.join(repoRoot, "package.json"), path.join(repoRoot, "web", "package.json")]) {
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

function ensureDependenciesAndBuild(repoRoot, forceBuild, log) {
  const webDir = path.join(repoRoot, "web");
  if (!fs.existsSync(path.join(webDir, "package.json"))) {
    throw new Error(`Invalid JobTrack directory: ${webDir} not found.`);
  }

  // 1. Self-healing npm install based on package-lock.json SHA-256 hash
  const currentLockHash = getLockHash(webDir);
  const lockMarker = path.join(webDir, ".installed-lock-hash");
  const recordedLockHash = fs.existsSync(lockMarker) ? fs.readFileSync(lockMarker, "utf-8").trim() : null;
  const hasNodeModules = fs.existsSync(path.join(webDir, "node_modules"));

  if (!hasNodeModules || !currentLockHash || currentLockHash !== recordedLockHash) {
    log.info("Installing/updating dependencies (npm install)...");
    // The updater inherits NODE_ENV=production from `next start`; npm would then skip and prune
    // devDependencies (tailwind, typescript, tsx), breaking the build and every worker script.
    const installRes = runCommand("npm", ["install", "--include=dev"], webDir, { NODE_ENV: undefined });
    if (installRes.status !== 0) {
      throw new Error("Dependency installation (npm install) failed.");
    }
    if (currentLockHash) {
      fs.writeFileSync(lockMarker, currentLockHash, "utf-8");
    }
  }

  // 2. Production build check
  const currentVersion = readInstalledVersion(repoRoot);
  const buildIdPath = path.join(webDir, ".next", "BUILD_ID");
  const buildVersionMarker = path.join(webDir, ".next", ".jobtrack-build-version");
  const recordedBuildVersion = fs.existsSync(buildVersionMarker)
    ? fs.readFileSync(buildVersionMarker, "utf-8").trim()
    : null;

  const needsBuild =
    forceBuild ||
    !fs.existsSync(buildIdPath) ||
    recordedBuildVersion !== currentVersion;

  if (needsBuild) {
    log.info(`Building JobTrack v${currentVersion} for fast local startup...`);
    const buildRes = runCommand("npm", ["run", "build"], webDir);
    if (buildRes.status !== 0) {
      throw new Error("Production build (npm run build) failed.");
    }
    fs.mkdirSync(path.join(webDir, ".next"), { recursive: true });
    fs.writeFileSync(buildVersionMarker, currentVersion, "utf-8");
  }
}

function restartServer(repoRoot, port, log) {
  const webDir = path.join(repoRoot, "web");
  const logDir = path.join(repoRoot, ".jobtrack");
  fs.mkdirSync(logDir, { recursive: true });
  const outFd = fs.openSync(path.join(logDir, "server.log"), "a");

  const hasBuild = fs.existsSync(path.join(webDir, ".next", "BUILD_ID"));
  const scriptName = hasBuild ? "start" : "dev";

  log.info(`Starting updated JobTrack server (${scriptName}) on port ${port}...`);
  const child = spawn("npm", ["run", scriptName], {
    cwd: webDir,
    env: { ...process.env, PORT: String(port) },
    detached: true,
    stdio: ["ignore", outFd, outFd],
    shell: process.platform === "win32",
    windowsHide: true,
  });
  child.unref();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const log = createLogger(opts.repoRoot, !opts.buildOnly);

  try {
    if (opts.waitPid) {
      await waitForPidExit(opts.waitPid, log);
    }

    let codeUpdated = false;
    if (!opts.buildOnly) {
      const target = await resolveUpdateTarget(opts, log);
      const hasGit = fs.existsSync(path.join(opts.repoRoot, ".git"));
      const gitCheck = hasGit ? runCommandCapture("git", ["--version"], opts.repoRoot) : { status: 1 };

      if (hasGit && gitCheck.status === 0) {
        await applyGitUpdate(opts.repoRoot, target, opts.stash, log);
      } else {
        await applyArchiveUpdate(opts.repoRoot, target, log);
      }
      codeUpdated = true;
    }

    ensureDependenciesAndBuild(opts.repoRoot, codeUpdated, log);

    if (opts.restart) {
      restartServer(opts.repoRoot, opts.port, log);
    }

    log.info("Update & build check complete.");
  } catch (err) {
    log.error(err?.message || String(err));
    if (opts.restart) {
      // Never leave the user stranded without a server if the update aborted before replacing code
      try {
        restartServer(opts.repoRoot, opts.port, log);
      } catch {
        // ignore
      }
    }
    process.exitCode = 1;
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

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main();
}
