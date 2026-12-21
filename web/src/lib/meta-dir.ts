import fs from "fs";
import path from "path";
import { LEGACY_META_DIR_NAME, META_DIR_NAME } from "./brand";
import { getDataDir } from "./paths";

/**
 * The app's private folder inside the data dir: the local database, logs, locks and updater
 * state. It was `.jobtrack/` before the rename to Shortlisted (v3.4) and is `.shortlisted/` now.
 *
 * Every process (server, workers, the db-host, the scheduled pipeline) resolves it through
 * getMetaDir(), which moves the old folder over the first time it is safe to:
 * - never while a database host from the old folder is still running (its files are open),
 * - never overwriting anything already in the new folder,
 * - and if a move fails (Windows file locks), this run keeps using the old folder and the
 *   next process tries again.
 * Mirrored in desktop/src/migrate.ts and scripts/portable-launcher.mjs.
 * TODO(rename cleanup, ~v3.7): drop the legacy folder handling.
 */

const resolved = new Map<string, string>();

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
 * Exported for tests; app code calls getMetaDir().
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

/** The app's private folder for the given data dir (default: this install's data dir). */
export function getMetaDir(dataDir: string = getDataDir()): string {
  const key = path.resolve(dataDir);
  const cached = resolved.get(key);
  if (cached) return cached;
  const dir = migrateMetaDir(key);
  // Only remember a finished move. While on the old folder, check again next time so this
  // process follows as soon as another process has moved it.
  if (path.basename(dir) === META_DIR_NAME) resolved.set(key, dir);
  return dir;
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

/** Test hook: forget resolved folders. */
export function resetMetaDirCache(): void {
  resolved.clear();
}
