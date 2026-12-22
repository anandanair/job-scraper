import fs from "fs";
import path from "path";
import { getPackagedMode } from "@/lib/paths";

const SOURCE_DIRS = ["src", "scripts"];
const SOURCE_FILE = /\.(ts|tsx|mts|cts|js|mjs|cjs|json|sql)$/;
const CACHE_MS = 10_000;
let cache: { webDir: string; at: number; newest: number } | null = null;

/** Newest modification time of the code a compiled worker is built from (web/src, web/scripts). */
export function newestSourceMtime(webDir: string): number {
  if (cache && cache.webDir === webDir && Date.now() - cache.at < CACHE_MS) return cache.newest;
  let newest = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (SOURCE_FILE.test(e.name)) {
        try {
          newest = Math.max(newest, fs.statSync(/*turbopackIgnore: true*/ full).mtimeMs);
        } catch {
          // file vanished mid-walk
        }
      }
    }
  };
  for (const d of SOURCE_DIRS) walk(path.join(webDir, d));
  cache = { webDir, at: Date.now(), newest };
  return newest;
}

/**
 * Whether to run `dist-workers/<name>.cjs` instead of the TypeScript script. Packaged installs
 * always use the compiled worker. A source checkout uses it only when it was built after the
 * latest code change (so dev never runs stale workers), or when tsx isn't installed.
 */
export function shouldUseCompiledWorker(compiledPath: string, webDir: string, tsxAvailable: boolean): boolean {
  if (!fs.existsSync(/*turbopackIgnore: true*/ compiledPath)) return false;
  if (getPackagedMode() !== null || !tsxAvailable) return true;
  try {
    const builtAt = fs.statSync(/*turbopackIgnore: true*/ compiledPath).mtimeMs;
    return builtAt >= newestSourceMtime(webDir);
  } catch {
    return true;
  }
}
