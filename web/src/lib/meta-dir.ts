import fs from "fs";
import path from "path";
import { LEGACY_META_DIR_NAME, META_DIR_NAME } from "./brand";
import { getDataDir } from "./paths";

/**
 * The app's private folder inside the data dir: the local database, logs, locks and updater
 * state. It was `.jobtrack/` before the rename to Shortlisted (v3.4) and is `.shortlisted/` now.
 *
 * Only an app start moves the old folder over: the server (instrumentation.ts calls
 * migrateMetaDirAtStartup), the desktop app and the portable launcher. Right after the move the
 * server re-registers the hourly task, whose script and log live in this folder. Every other
 * process (workers, the db-host, the scheduled pipeline) only resolves it with getMetaDir():
 * a background run that moved the folder holding its own task script would stop the schedule.
 * The move:
 * - never happens while a database host from the old folder is still running (its files are open),
 * - never overwrites anything already in the new folder,
 * - and if it fails (Windows file locks), the old folder stays in use until the next app start.
 * Mirrored in desktop/src/migrate.ts and scripts/portable-launcher.mjs.
 * TODO(rename cleanup, after 2027-06-21): drop the legacy folder handling.
 */

function exists(p: string): boolean {
  return fs.existsSync(/*turbopackIgnore: true*/ p);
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
export function hasLiveDbHost(dir: string): boolean {
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ path.join(dir, "db-host.json"), "utf-8");
    const pid = Number(JSON.parse(raw)?.pid);
    return Number.isInteger(pid) && pid > 0 && pid !== process.pid && isPidAlive(pid);
  } catch {
    return false;
  }
}

function tryRename(from: string, to: string): boolean {
  try {
    fs.renameSync(/*turbopackIgnore: true*/ from, to);
    return true;
  } catch {
    return false;
  }
}

/**
 * Moves <dataDir>/.jobtrack to <dataDir>/.shortlisted when safe and returns the folder to use.
 * App code calls migrateMetaDirAtStartup() (server start) or getMetaDir() (everything else).
 */
export function migrateMetaDir(dataDir: string): string {
  const current = path.join(dataDir, META_DIR_NAME);
  const legacy = path.join(dataDir, LEGACY_META_DIR_NAME);

  if (!exists(legacy)) return current;
  if (hasLiveDbHost(legacy)) return legacy;

  if (!exists(current)) {
    if (tryRename(legacy, current)) return current;
    // Another process may have won the race; otherwise the folder is locked: retry next run.
    return exists(current) ? current : legacy;
  }

  // Both exist: the new folder was created first (a log written early), or the v3.3 updater
  // wrote its status files into the old folder after the move. Move over what's missing.
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(/*turbopackIgnore: true*/ legacy);
  } catch {
    entries = [];
  }
  for (const name of entries) {
    const target = path.join(current, name);
    if (!exists(target)) tryRename(path.join(legacy, name), target);
  }
  try {
    fs.rmdirSync(/*turbopackIgnore: true*/ legacy); // only succeeds when empty
  } catch {
    // leftovers stay; they are duplicates of what the new folder already has
  }

  // The database decides: use the old folder only if its database could not be moved.
  if (!exists(path.join(current, "db")) && exists(path.join(legacy, "db"))) return legacy;
  return current;
}

/** Server start: move the old folder over if it is safe now. Returns the folder to use. */
export function migrateMetaDirAtStartup(dataDir: string = getDataDir()): string {
  return migrateMetaDir(path.resolve(dataDir));
}

/**
 * The app's private folder for the given data dir (default: this install's data dir), without
 * moving anything. The folder holding the database wins; otherwise the new folder if it exists.
 */
export function getMetaDir(dataDir: string = getDataDir()): string {
  const root = path.resolve(dataDir);
  const current = path.join(root, META_DIR_NAME);
  const legacy = path.join(root, LEGACY_META_DIR_NAME);
  if (exists(path.join(current, "db"))) return current;
  if (exists(path.join(legacy, "db"))) return legacy;
  if (exists(current) || !exists(legacy)) return current;
  return legacy;
}

/** Both possible locations of a file in the private folder, newest-name first. */
export function metaFileCandidates(dataDir: string, fileName: string): string[] {
  return [path.join(dataDir, META_DIR_NAME, fileName), path.join(dataDir, LEGACY_META_DIR_NAME, fileName)];
}

/**
 * Of the copies of a file in the new and old private folder, the one changed last (or null).
 * The v3.3 updater keeps writing update-status.json and last-update.log to the old folder
 * while the first v3.4 server boots.
 */
export function newestMetaFile(dataDir: string, fileName: string): string | null {
  let best: { file: string; mtime: number } | null = null;
  for (const file of metaFileCandidates(dataDir, fileName)) {
    try {
      const mtime = fs.statSync(/*turbopackIgnore: true*/ file).mtimeMs;
      if (!best || mtime > best.mtime) best = { file, mtime };
    } catch {
      // missing
    }
  }
  return best?.file ?? null;
}
