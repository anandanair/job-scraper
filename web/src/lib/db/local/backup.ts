import fs from "fs";
import { getDbMode, isLocalDbSupported, type DbMode } from "@/lib/db/mode";
import { getSetupState } from "@/lib/setup/setupState";
import { writeDbMode } from "@/lib/setup/envWriter";
import { callHostControl, ensureDbHost, resetLocalDbConnection, startKeepalive } from "./hostClient";
import { resetLocalSchemaCache } from "./client";
import { folderSize, getLastExportPath, getLocalDbDir } from "./paths";

/**
 * Server side of "On this computer" in setup and Settings → Data: switching to the local
 * database, downloading a backup, and restoring one.
 */

export class LocalDataError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

const EXPORT_TIMEOUT_MS = 5 * 60_000;
const RESTORE_TIMEOUT_MS = 10 * 60_000;

/**
 * Whether this install may switch to the local database without bringing its data along
 * (setup step 1, restoring a backup). A finished Supabase setup moves its data instead
 * (Settings → Data → Move to this computer, lib/db/move), so it is refused here.
 */
export async function assertCanUseLocal(): Promise<DbMode | null> {
  if (!isLocalDbSupported()) {
    throw new LocalDataError("This installation can't keep data on the computer. Use Supabase instead.", 400);
  }
  const mode = getDbMode();
  if (mode === "supabase") {
    const state = await getSetupState();
    if (state.isCompleted) {
      throw new LocalDataError(
        "Your data is in Supabase. To bring it to this computer, use Settings → Data → Move to this computer.",
        409
      );
    }
  }
  return mode;
}

/** Makes the local database the active one and waits until it is ready. */
export async function switchToLocal(): Promise<void> {
  const previous = await assertCanUseLocal();
  if (previous !== "local") writeDbMode("local");
  try {
    await ensureDbHost();
    startKeepalive();
  } catch (err) {
    if (previous !== "local") writeDbMode(previous);
    throw err;
  }
}

/** A gzipped tarball of the database (the host's PGlite dumpDataDir). */
export async function exportLocalDatabase(): Promise<Response> {
  if (getDbMode() !== "local") throw new LocalDataError("Your data is not on this computer.", 400);
  const info = await ensureDbHost();
  const res = await callHostControl(info, "/export", { method: "POST", timeoutMs: EXPORT_TIMEOUT_MS });
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Backup failed (HTTP ${res.status}).`);
  }
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ getLastExportPath(), new Date().toISOString());
  } catch {
    // Only feeds the "last backup" line in Settings.
  }
  return res;
}

/**
 * Replaces the local database with a backup. From setup step 1 this also picks "On this
 * computer"; if the restore fails, the earlier choice is put back.
 */
export async function restoreLocalDatabase(body: ReadableStream<Uint8Array>): Promise<void> {
  const previous = await assertCanUseLocal();
  if (previous !== "local") writeDbMode("local");
  try {
    const info = await ensureDbHost();
    const res = await callHostControl(info, "/restore", {
      method: "POST",
      body,
      timeoutMs: RESTORE_TIMEOUT_MS,
      headers: { "content-type": "application/gzip" },
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new LocalDataError(data?.error || `Restore failed (HTTP ${res.status}).`, res.status === 500 ? 400 : 502);
    }
  } catch (err) {
    if (previous !== "local") writeDbMode(previous);
    throw err;
  } finally {
    // The host reopened the database (possibly on a new port) with a different schema state.
    resetLocalDbConnection();
    resetLocalSchemaCache();
  }
  startKeepalive();
}

export interface LocalDataInfo {
  mode: DbMode | null;
  localSupported: boolean;
  folder: string | null;
  sizeBytes: number | null;
  lastExportAt: string | null;
}

export function getLocalDataInfo(): LocalDataInfo {
  const mode = getDbMode();
  const localSupported = isLocalDbSupported();
  if (mode !== "local") {
    return { mode, localSupported, folder: null, sizeBytes: null, lastExportAt: null };
  }
  const folder = getLocalDbDir();
  let lastExportAt: string | null = null;
  try {
    lastExportAt = fs.readFileSync(/*turbopackIgnore: true*/ getLastExportPath(), "utf-8").trim() || null;
  } catch {
    // never exported
  }
  return { mode, localSupported, folder, sizeBytes: folderSize(folder), lastExportAt };
}
