import fs from "fs";
import os from "os";
import path from "path";

export type PackagedMode = "portable" | "electron";

/**
 * The server's working directory, opaque to Next.js build-time file tracing.
 *
 * Tracing folds `process.cwd()` into the project root, so every fs call built on it
 * (including the ".." candidates in getRuntimeRoot) made the build trace the whole repo,
 * including gitignored dist/ and desktop/ build output, and run out of memory. Runtime
 * files the server needs are listed in next.config.ts outputFileTracingIncludes instead.
 * Use this instead of process.cwd() anywhere in server code that touches the filesystem.
 */
export function currentDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd());
}

function hasRuntimeMarkers(dir: string): boolean {
  return (
    fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, ".jobtrack-portable")) ||
    fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "supabase_setup", "init.sql")) ||
    (fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "web", "package.json")) &&
      (fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "package.json")) ||
        fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "start.bat")) ||
        fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "start.sh"))))
  );
}

/**
 * Resolves the root containing JobTrack's runtime files (package.json,
 * supabase_setup/, release-notes/, dist-workers/, etc.).
 */
export function getRuntimeRoot(cwd: string = currentDir()): string {
  const explicit = process.env.JOBTRACK_RUNTIME_DIR?.trim();
  if (explicit) return path.resolve(explicit);

  const candidates = [
    path.resolve(cwd),
    path.resolve(cwd, ".."),
    path.resolve(cwd, "..", ".."),
  ];
  for (const dir of candidates) {
    if (hasRuntimeMarkers(dir)) return dir;
  }
  return path.resolve(cwd);
}

/**
 * Detects whether JobTrack is running as a packaged Portable or Electron build.
 */
export function getPackagedMode(cwd: string = currentDir()): PackagedMode | null {
  const raw = (process.env.JOBTRACK_PACKAGED || "").trim().toLowerCase();
  if (raw === "electron") return "electron";
  if (raw === "portable" || raw === "1" || raw === "true") return "portable";

  const runtimeRoot = getRuntimeRoot(cwd);
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(runtimeRoot, ".jobtrack-portable"))) {
    return "portable";
  }
  return null;
}

export function isPackagedRuntime(cwd: string = currentDir()): boolean {
  return getPackagedMode(cwd) !== null;
}

/**
 * Standard OS-native writable App Data directory for packaged installs.
 */
export function getDefaultAppDataDir(): string {
  if (process.platform === "win32") {
    const appData =
      process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "JobTrack");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "JobTrack");
  }
  return path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
    "jobtrack"
  );
}

/**
 * Resolves the writable directory for user credentials (.env.local) and logs (.jobtrack/).
 * Packaged builds use OS App Data (or JOBTRACK_DATA_DIR); dev/Git installs use the repo root.
 */
export function getDataDir(cwd: string = currentDir()): string {
  const explicit = process.env.JOBTRACK_DATA_DIR?.trim();
  if (explicit) return path.resolve(explicit);

  if (isPackagedRuntime(cwd)) {
    return getDefaultAppDataDir();
  }
  return getRuntimeRoot(cwd);
}

/**
 * Resolves the web/ directory (containing dist-workers/, scripts/, .next/) for both
 * dev/Git checkouts and standalone packaged layouts.
 */
export function getWebDir(cwd: string = currentDir()): string {
  const resolvedCwd = path.resolve(cwd);
  if (
    fs.existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ resolvedCwd, "next.config.ts")) ||
    fs.existsSync(/*turbopackIgnore: true*/ path.join(resolvedCwd, "next.config.js")) ||
    fs.existsSync(/*turbopackIgnore: true*/ path.join(resolvedCwd, "dist-workers")) ||
    fs.existsSync(/*turbopackIgnore: true*/ path.join(resolvedCwd, "server.js"))
  ) {
    return resolvedCwd;
  }
  const runtimeWeb = path.join(getRuntimeRoot(cwd), "web");
  if (fs.existsSync(/*turbopackIgnore: true*/ runtimeWeb)) return runtimeWeb;
  return resolvedCwd;
}

/**
 * One-time non-destructive migration of Supabase credentials from a legacy ~/JobTrack
 * install into the packaged OS App Data directory.
 */
export function migrateLegacyEnvIfNeeded(
  extraCandidates: string[] = []
): { migrated: boolean; source?: string; target?: string } {
  if (!isPackagedRuntime() && !process.env.JOBTRACK_DATA_DIR?.trim()) {
    return { migrated: false };
  }

  const dataDir = getDataDir();
  const targetEnv = path.join(dataDir, ".env.local");
  if (fs.existsSync(/*turbopackIgnore: true*/ targetEnv)) {
    return { migrated: false };
  }

  const runtimeRoot = getRuntimeRoot();
  const defaultInstallDir = path.join(os.homedir(), "JobTrack");
  const candidates = [
    ...extraCandidates,
    path.join(runtimeRoot, "web", ".env.local"),
    path.join(runtimeRoot, ".env.local"),
    path.join(defaultInstallDir, "web", ".env.local"),
    path.join(defaultInstallDir, ".env"),
  ];

  for (const src of candidates) {
    try {
      if (!src || !fs.existsSync(/*turbopackIgnore: true*/ src)) continue;
      const content = fs.readFileSync(/*turbopackIgnore: true*/ src, "utf-8");
      if (!content.trim()) continue;
      if (!content.includes("SUPABASE_URL") && !content.includes("SUPABASE_SERVICE_ROLE_KEY")) {
        continue;
      }
      fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
      const tmp = `${targetEnv}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(/*turbopackIgnore: true*/ tmp, content, { encoding: "utf-8", mode: 0o600 });
      fs.renameSync(/*turbopackIgnore: true*/ tmp, targetEnv);
      return { migrated: true, source: src, target: targetEnv };
    } catch {
      // ignore unreadable candidate
    }
  }

  return { migrated: false };
}
