import fs from "fs";
import path from "path";

/**
 * Cross-process lock built on an atomic mkdir. The holder refreshes the folder's mtime
 * (heartbeat); a lock whose heartbeat is older than `staleMs`, or whose owner process is
 * gone, may be taken over.
 */

export interface LockOwner {
  pid: number;
  acquiredAt: string;
}

export interface HeldLock {
  release(): void;
  /** True while this process still owns the lock folder. */
  isHeld(): boolean;
}

export interface AcquireOptions {
  staleMs?: number;
  heartbeatMs?: number;
  /** Overridable for tests. */
  now?: () => number;
  isPidAlive?: (pid: number) => boolean;
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function ownerFile(lockDir: string): string {
  return path.join(lockDir, "owner.json");
}

export function readLockOwner(lockDir: string): LockOwner | null {
  try {
    return JSON.parse(fs.readFileSync(ownerFile(lockDir), "utf-8")) as LockOwner;
  } catch {
    return null;
  }
}

/** True when the lock folder exists but its holder is gone or silent. */
export function isLockStale(lockDir: string, options: AcquireOptions = {}): boolean {
  const staleMs = options.staleMs ?? 30_000;
  const now = options.now ?? Date.now;
  const alive = options.isPidAlive ?? isPidAlive;
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(lockDir).mtimeMs;
  } catch {
    return false; // no lock at all
  }
  const owner = readLockOwner(lockDir);
  if (owner && !alive(owner.pid)) return true;
  // No owner file yet: the holder is mid-acquire; give it the same grace period.
  return now() - mtimeMs > staleMs;
}

function tryMkdir(lockDir: string): boolean {
  try {
    fs.mkdirSync(lockDir);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw err;
  }
}

/** Returns the lock, or null when another live process holds it. */
export function acquireLock(lockDir: string, options: AcquireOptions = {}): HeldLock | null {
  fs.mkdirSync(path.dirname(lockDir), { recursive: true });

  let acquired = tryMkdir(lockDir);
  if (!acquired && isLockStale(lockDir, options)) {
    // Move the stale lock aside first so a concurrent taker cannot delete a fresh lock.
    const aside = `${lockDir}.stale-${process.pid}-${Date.now()}`;
    try {
      fs.renameSync(lockDir, aside);
      fs.rmSync(aside, { recursive: true, force: true });
    } catch {
      // Someone else moved it; fall through to a normal attempt.
    }
    acquired = tryMkdir(lockDir);
  }
  if (!acquired) return null;

  const owner: LockOwner = { pid: process.pid, acquiredAt: new Date().toISOString() };
  fs.writeFileSync(ownerFile(lockDir), JSON.stringify(owner), "utf-8");

  const heartbeatMs = options.heartbeatMs ?? 5_000;
  let released = false;
  const timer = setInterval(() => {
    try {
      const t = new Date();
      fs.utimesSync(lockDir, t, t);
    } catch {
      // lock folder removed under us; isHeld() reports it
    }
  }, heartbeatMs);
  timer.unref?.();

  return {
    isHeld() {
      if (released) return false;
      return readLockOwner(lockDir)?.pid === process.pid;
    },
    release() {
      if (released) return;
      released = true;
      clearInterval(timer);
      if (readLockOwner(lockDir)?.pid === process.pid) {
        fs.rmSync(lockDir, { recursive: true, force: true });
      }
    },
  };
}
