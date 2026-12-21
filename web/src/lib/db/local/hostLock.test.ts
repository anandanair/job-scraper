import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, isLockStale, readLockOwner } from "./hostLock";

describe("hostLock", () => {
  let dir: string;
  let lockDir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-lock-"));
    lockDir = path.join(dir, "host.lock");
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("gives the lock to one holder at a time", () => {
    const first = acquireLock(lockDir);
    expect(first).not.toBeNull();
    expect(acquireLock(lockDir)).toBeNull();
    expect(readLockOwner(lockDir)?.pid).toBe(process.pid);
    first!.release();
    const second = acquireLock(lockDir);
    expect(second).not.toBeNull();
    second!.release();
  });

  it("takes over a lock whose owner process is gone", () => {
    fs.mkdirSync(lockDir);
    fs.writeFileSync(path.join(lockDir, "owner.json"), JSON.stringify({ pid: 999999, acquiredAt: "" }));
    expect(isLockStale(lockDir, { isPidAlive: () => false })).toBe(true);
    const lock = acquireLock(lockDir, { isPidAlive: () => false });
    expect(lock).not.toBeNull();
    expect(lock!.isHeld()).toBe(true);
    lock!.release();
  });

  it("takes over a lock whose heartbeat stopped", () => {
    fs.mkdirSync(lockDir);
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(lockDir, old, old);
    expect(isLockStale(lockDir, { staleMs: 30_000 })).toBe(true);
  });

  it("respects a live, fresh lock", () => {
    const lock = acquireLock(lockDir)!;
    expect(isLockStale(lockDir)).toBe(false);
    lock.release();
    expect(fs.existsSync(lockDir)).toBe(false);
  });
});
