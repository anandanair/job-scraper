import fs from "fs";
import path from "path";
import { getMetaDir } from "@/lib/meta-dir";
import { processDbProfile, type DbProfile } from "./profile";

/** Folder (under the meta dir) that holds the demo workspace's own database and host files. */
export const DEMO_DB_FOLDER = "demo";

/**
 * Everything the local database owns lives under <dataDir>/.shortlisted/ (see meta-dir.ts);
 * the demo workspace keeps a separate copy of the same layout under .shortlisted/demo/.
 * The default profile is the process's own: "demo" only in a demo db-host.
 */
export function getLocalDbRoot(profile: DbProfile = processDbProfile()): string {
  return profile === "demo" ? path.join(getMetaDir(), DEMO_DB_FOLDER) : getMetaDir();
}

/** The PGlite data directory (a real Postgres PGDATA). */
export function getLocalDbDir(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db");
}

/** Written by the running db-host: how to reach it. */
export function getHostInfoPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-host.json");
}

/** Held by the running db-host (folder lock with heartbeat). */
export function getHostLockPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-host.lock");
}

/** Short-lived lock taken while a client spawns a host, so two clients never race. */
export function getHostSpawnLockPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-host-spawn.lock");
}

/** Host stdout/stderr. */
export function getHostLogPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-host.log");
}

/** Safety copies made before a PGlite version change, and the folder kept after a restore. */
export function getLocalDbBackupsDir(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-backups");
}

/** Records the PGlite version that last wrote the data directory. */
export function getPgliteStampPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-pglite-version");
}

/** When the last backup was downloaded (Settings → Data). */
export function getLastExportPath(profile?: DbProfile): string {
  return path.join(getLocalDbRoot(profile), "db-last-export");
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

export function readHostInfo(profile?: DbProfile): HostInfo | null {
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ getHostInfoPath(profile), "utf-8");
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
