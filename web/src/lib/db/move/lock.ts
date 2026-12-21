import fs from "fs";
import path from "path";
import { getLocalDbRoot } from "../local/paths";

/**
 * Marks a move between databases as in progress, so scheduled runs and "Run now" wait.
 * A file (not memory) because the scheduled pipeline runs in its own process.
 */

const STALE_MS = 30 * 60_000;

export function getMoveLockPath(): string {
  return path.join(getLocalDbRoot(), "move-in-progress");
}

export function writeMoveLock(): void {
  const file = getMoveLockPath();
  fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  fs.writeFileSync(
    /*turbopackIgnore: true*/ file,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })
  );
}

export function clearMoveLock(): void {
  try {
    fs.rmSync(/*turbopackIgnore: true*/ getMoveLockPath(), { force: true });
  } catch {
    // Treated as stale after STALE_MS anyway.
  }
}

/** True while a move is running (a lock older than 30 minutes is ignored). */
export function isMoveInProgress(now = Date.now()): boolean {
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ getMoveLockPath(), "utf-8");
    const startedAt = Date.parse((JSON.parse(raw) as { startedAt?: string }).startedAt ?? "");
    return Number.isFinite(startedAt) && now - startedAt < STALE_MS;
  } catch {
    return false;
  }
}
