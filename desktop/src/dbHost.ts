import fs from "fs";
import path from "path";
import { META_DIR_NAME } from "./brand";
import { metaFileCandidates } from "./migrate";

/**
 * The local database host (web/scripts/db-host.ts) runs as its own detached process on
 * Electron's binary. Quitting or updating must stop it cleanly: an abrupt kill risks an
 * unflushed database and keeps the app's exe locked while the installer swaps files.
 * Matches HostInfo in web/src/lib/db/local/paths.ts.
 */
interface HostInfo {
  pid: number;
  controlPort: number;
  token: string;
}

function readHostInfo(files: string[]): HostInfo | null {
  for (const file of files) {
    try {
      const info = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<HostInfo>;
      if (info.pid && info.controlPort && info.token) return info as HostInfo;
    } catch {
      // try the other location
    }
  }
  return null;
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Asks the database hosts to shut down and waits up to `timeoutMs` for each to exit: the
 * user's database (.jobtrack/ until the first launch after the rename moved it, see
 * migrate.ts) and the demo workspace's (.shortlisted/demo/).
 */
export async function stopLocalDbHost(dataDir: string, timeoutMs = 5000): Promise<void> {
  await Promise.all([
    stopHost(metaFileCandidates(dataDir, "db-host.json"), timeoutMs),
    stopHost([path.join(dataDir, META_DIR_NAME, "demo", "db-host.json")], timeoutMs),
  ]);
}

async function stopHost(infoFiles: string[], timeoutMs: number): Promise<void> {
  const info = readHostInfo(infoFiles);
  if (!info || !isPidAlive(info.pid)) return;
  const deadline = Date.now() + timeoutMs;
  try {
    await fetch(`http://127.0.0.1:${info.controlPort}/shutdown`, {
      method: "POST",
      headers: { Authorization: `Bearer ${info.token}` },
      signal: AbortSignal.timeout(Math.min(2000, timeoutMs)),
    });
  } catch {
    // The host may already be closing; the wait below decides.
  }
  while (Date.now() < deadline) {
    if (!isPidAlive(info.pid)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.warn(`[Shortlisted Desktop] Database host (PID ${info.pid}) did not stop in time.`);
}
