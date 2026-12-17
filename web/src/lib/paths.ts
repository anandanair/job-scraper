import fs from "fs";
import os from "os";
import path from "path";

export type PackagedMode = "portable" | "electron";

function hasRuntimeMarkers(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, ".jobtrack-portable")) ||
    fs.existsSync(path.join(dir, "supabase_setup", "init.sql")) ||
    (fs.existsSync(path.join(dir, "web", "package.json")) &&
      (fs.existsSync(path.join(dir, "package.json")) ||
        fs.existsSync(path.join(dir, "start.bat")) ||
        fs.existsSync(path.join(dir, "start.sh"))))
  );
}

/**
 * Resolves the root containing JobTrack's runtime files (package.json,
 * supabase_setup/, release-notes/, dist-workers/, etc.).
 */
export function getRuntimeRoot(cwd: string = process.cwd()): string {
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
export function getPackagedMode(cwd: string = process.cwd()): PackagedMode | null {
  const raw = (process.env.JOBTRACK_PACKAGED || "").trim().toLowerCase();
  if (raw === "electron") return "electron";
  if (raw === "portable" || raw === "1" || raw === "true") return "portable";

  const runtimeRoot = getRuntimeRoot(cwd);
  if (fs.existsSync(path.join(runtimeRoot, ".jobtrack-portable"))) {
    return "portable";
  }
  return null;
}

export function isPackagedRuntime(cwd: string = process.cwd()): boolean {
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
export function getDataDir(cwd: string = process.cwd()): string {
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
export function getWebDir(cwd: string = process.cwd()): string {
  const resolvedCwd = path.resolve(cwd);
  if (
    fs.existsSync(path.join(resolvedCwd, "next.config.ts")) ||
    fs.existsSync(path.join(resolvedCwd, "next.config.js")) ||
    fs.existsSync(path.join(resolvedCwd, "dist-workers")) ||
    fs.existsSync(path.join(resolvedCwd, "server.js"))
  ) {
    return resolvedCwd;
  }
  const runtimeWeb = path.join(getRuntimeRoot(cwd), "web");
  if (fs.existsSync(runtimeWeb)) return runtimeWeb;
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
  if (fs.existsSync(targetEnv)) {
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
      if (!src || !fs.existsSync(src)) continue;
      const content = fs.readFileSync(src, "utf-8");
      if (!content.trim()) continue;
      if (!content.includes("SUPABASE_URL") && !content.includes("SUPABASE_SERVICE_ROLE_KEY")) {
        continue;
      }
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${targetEnv}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, content, { encoding: "utf-8", mode: 0o600 });
      fs.renameSync(tmp, targetEnv);
      return { migrated: true, source: src, target: targetEnv };
    } catch {
      // ignore unreadable candidate
    }
  }

  return { migrated: false };
}
