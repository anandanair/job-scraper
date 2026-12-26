import fs from "fs";
import path from "path";
import { getMetaDir } from "@/lib/meta-dir";
import { getDataDir } from "@/lib/paths";

/** One search or visit at a time on this computer: they share LinkedIn's limits. */

const STALE_MS = 2 * 60 * 60 * 1000;

const lockPath = () => path.join(getMetaDir(getDataDir()), "pipeline.lock");

interface LockPayload {
  pid: number;
  startedAt: string;
}

function isPidAlive(pid: number): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** False when another one is running. */
export function acquirePipelineLock(file = lockPath()): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    try {
      const existing = JSON.parse(fs.readFileSync(file, "utf-8")) as LockPayload;
      if (isPidAlive(existing.pid) && Date.now() - new Date(existing.startedAt).getTime() < STALE_MS) return false;
    } catch {
      // Stale/corrupted lock -> overwrite
    }
  }
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), "utf-8");
  return true;
}

export function releasePipelineLock(file = lockPath()): void {
  try {
    if (!fs.existsSync(file)) return;
    const data = JSON.parse(fs.readFileSync(file, "utf-8")) as LockPayload;
    if (data.pid === process.pid) fs.unlinkSync(file);
  } catch {
    // ignore
  }
}
