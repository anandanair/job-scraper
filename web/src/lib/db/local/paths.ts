import fs from "fs";
import path from "path";
import { getMetaDir } from "@/lib/meta-dir";

/** Everything the local database owns lives under <dataDir>/.shortlisted/ (see meta-dir.ts). */
export function getLocalDbRoot(): string {
  return getMetaDir();
}

/** The PGlite data directory (a real Postgres PGDATA). */
export function getLocalDbDir(): string {
  return path.join(getLocalDbRoot(), "db");
}

/** Written by the running db-host: how to reach it. */
export function getHostInfoPath(): string {
  return path.join(getLocalDbRoot(), "db-host.json");
}

/** Held by the running db-host (folder lock with heartbeat). */
export function getHostLockPath(): string {
  return path.join(getLocalDbRoot(), "db-host.lock");
}

/** Short-lived lock taken while a client spawns a host, so two clients never race. */
export function getHostSpawnLockPath(): string {
  return path.join(getLocalDbRoot(), "db-host-spawn.lock");
}

/** Host stdout/stderr. */
export function getHostLogPath(): string {
  return path.join(getLocalDbRoot(), "db-host.log");
}

/** Safety copies made before a PGlite version change, and the folder kept after a restore. */
export function getLocalDbBackupsDir(): string {
  return path.join(getLocalDbRoot(), "db-backups");
}

/** Records the PGlite version that last wrote the data directory. */
export function getPgliteStampPath(): string {
  return path.join(getLocalDbRoot(), "db-pglite-version");
}

/** When the last backup was downloaded (Settings → Data). */
export function getLastExportPath(): string {
  return path.join(getLocalDbRoot(), "db-last-export");
}

export interface HostInfo {
  pid: number;
  pgPort: number;
  controlPort: number;
  token: string;
  appVersion: string;
  pgliteVersion: string;
  startedAt: string;
}

export function readHostInfo(): HostInfo | null {
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ getHostInfoPath(), "utf-8");
    const info = JSON.parse(raw) as HostInfo;
    if (!info || typeof info.pgPort !== "number" || typeof info.controlPort !== "number") return null;
    return info;
  } catch {
    return null;
  }
}

/** Total size of a folder in bytes (0 when missing). */
export function folderSize(dir: string): number {
  let total = 0;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += folderSize(full);
    else {
      try {
        total += fs.statSync(/*turbopackIgnore: true*/ full).size;
      } catch {
        // ignore files that vanish mid-scan
      }
    }
  }
  return total;
}
