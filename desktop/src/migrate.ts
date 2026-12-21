import fs from "fs";
import path from "path";
import { LEGACY_META_DIR_NAME, META_DIR_NAME } from "./brand";

/**
 * First-launch moves for installs from before the rename to Shortlisted (v3.4).
 * Mirrors web/src/lib/meta-dir.ts (the private folder) and the app-data move in
 * scripts/portable-launcher.mjs. Nothing here deletes user data or overwrites files: a step
 * that can't finish leaves the old location in use, and the next launch tries again.
 * TODO(rename cleanup, after 2027-06-21): drop.
 */

function exists(p: string): boolean {
  return fs.existsSync(p);
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

/** True when db-host.json in dir names a process that is still running. */
function hasLiveDbHost(dir: string): boolean {
  try {
    const pid = Number(JSON.parse(fs.readFileSync(path.join(dir, "db-host.json"), "utf8"))?.pid);
    return Number.isInteger(pid) && pid > 0 && isPidAlive(pid);
  } catch {
    return false;
  }
}

function tryRename(from: string, to: string): boolean {
  try {
    fs.renameSync(from, to);
    return true;
  } catch {
    return false;
  }
}

/**
 * True when a Chromium/Electron instance still runs from this profile folder. On macOS/Linux
 * it keeps a SingletonLock symlink ("<host>-<pid>"); on Windows its open files already make
 * a rename of the folder fail.
 */
function hasRunningInstance(dir: string): boolean {
  try {
    const target = fs.readlinkSync(path.join(dir, "SingletonLock"));
    const pid = Number(String(target).split("-").pop());
    return Number.isInteger(pid) && pid > 0 && pid !== process.pid && isPidAlive(pid);
  } catch {
    return false;
  }
}

/** A data dir that holds the user's setup or local database. */
function hasUserData(dir: string): boolean {
  return (
    exists(path.join(dir, ".env.local")) ||
    exists(path.join(dir, META_DIR_NAME, "db")) ||
    exists(path.join(dir, LEGACY_META_DIR_NAME, "db"))
  );
}

/**
 * Moves the app-data folder from its JobTrack-era name to the new one and returns the folder
 * to use. Runs before Electron or the server touch either folder. All or nothing: the old
 * folder is renamed in one step, so settings, database and browser storage (whose cookies
 * depend on the "Local State" key file next to them) always stay together.
 */
export function migrateAppDataDir(legacyDir: string, newDir: string): string {
  if (!exists(legacyDir) || path.resolve(legacyDir) === path.resolve(newDir)) return newDir;
  if (hasUserData(newDir)) return newDir;
  if (!hasUserData(legacyDir)) return newDir;
  if (
    hasRunningInstance(legacyDir) ||
    hasLiveDbHost(path.join(legacyDir, LEGACY_META_DIR_NAME)) ||
    hasLiveDbHost(path.join(legacyDir, META_DIR_NAME))
  ) {
    return legacyDir;
  }

  // A new folder without user data (caches from an earlier start) is set aside, not merged.
  let setAside: string | null = null;
  if (exists(newDir)) {
    setAside = `${newDir}.before-rename-${Date.now()}`;
    if (!tryRename(newDir, setAside)) return legacyDir;
  }
  if (tryRename(legacyDir, newDir)) {
    if (setAside) {
      try {
        fs.rmSync(setAside, { recursive: true, force: true });
      } catch {
        // only caches; harmless if left behind
      }
    }
    return newDir;
  }
  if (setAside) tryRename(setAside, newDir);
  return legacyDir;
}

/** Moves <dataDir>/.jobtrack to <dataDir>/.shortlisted when safe; returns the folder to use. */
export function migrateMetaDir(dataDir: string): string {
  const current = path.join(dataDir, META_DIR_NAME);
  const legacy = path.join(dataDir, LEGACY_META_DIR_NAME);
  if (!exists(legacy)) return current;
  if (hasLiveDbHost(legacy)) return legacy;
  if (!exists(current)) {
    if (tryRename(legacy, current)) return current;
    return exists(current) ? current : legacy;
  }
  for (const name of fs.readdirSync(legacy)) {
    const target = path.join(current, name);
    if (!exists(target)) tryRename(path.join(legacy, name), target);
  }
  try {
    fs.rmdirSync(legacy);
  } catch {
    // leftovers are duplicates of what the new folder already has
  }
  if (!exists(path.join(current, "db")) && exists(path.join(legacy, "db"))) return legacy;
  return current;
}

/** Both possible locations of a file in the private folder, newest-name first. */
export function metaFileCandidates(dataDir: string, fileName: string): string[] {
  return [path.join(dataDir, META_DIR_NAME, fileName), path.join(dataDir, LEGACY_META_DIR_NAME, fileName)];
}
