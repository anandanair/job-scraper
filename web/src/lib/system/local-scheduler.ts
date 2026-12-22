import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { getMetaDir } from "@/lib/meta-dir";
import { shouldUseCompiledWorker } from "./compiled-worker";
import {
  getDataDir,
  getPackagedMode,
  getRuntimeRoot,
  getWebDir,
} from "@/lib/paths";

export const WINDOWS_TASK_NAME = "Shortlisted-Hourly-Pipeline";
export const MACOS_LAUNCHD_LABEL = "com.shortlisted.pipeline";
export const LINUX_CRON_MARKER = "# Shortlisted-Hourly-Pipeline";

/**
 * Names the hourly task had before the rename to Shortlisted (v3.4). migrateLegacySchedule()
 * re-registers such a task under the new names on startup.
 * TODO(rename cleanup, after 2027-06-21): drop.
 */
export const LEGACY_WINDOWS_TASK_NAME = "JobTrack-Hourly-Pipeline";
export const LEGACY_MACOS_LAUNCHD_LABEL = "com.jobtrack.pipeline";
export const LEGACY_LINUX_CRON_MARKER = "# JobTrack-Hourly-Pipeline";

export interface LocalScheduleStatus {
  supported: boolean;
  unsupportedReason?: string;
  os: string;
  installed: boolean;
  enabled: boolean;
  taskLabel: string;
  scheduleDescription: string;
  logPath: string;
}

export function isServerlessEnvironment(): boolean {
  return Boolean(
    process.env.VERCEL === "1" ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY === "true"
  );
}

export function buildWindowsVbsScript(
  webDir: string,
  logPath: string,
  commandLine: string = "npm run pipeline",
  envVars: Record<string, string> = {}
): string {
  const escapedLog = logPath.replace(/"/g, '""');
  const escapedWebDir = webDir.replace(/"/g, '""');
  const envPrefix = Object.entries(envVars)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `set ""${k}=${v.replace(/"/g, "")}"" && `)
    .join("");
  const cmdExpr = `${envPrefix}${commandLine}`.replace(/"/g, '""');
  return [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.CurrentDirectory = "${escapedWebDir}"`,
    `WshShell.Run "cmd /c ${cmdExpr} >> ""${escapedLog}"" 2>&1", 0, False`,
    "",
  ].join("\r\n");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildMacOsLaunchdPlist(
  webDir: string,
  logPath: string,
  nodeBinDir?: string,
  commandLine: string = "npm run pipeline",
  envVars: Record<string, string> = {}
): string {
  const pathPrefix = nodeBinDir ? `${nodeBinDir}:` : "";
  const escapedCmd = escapeXml(
    `cd "${webDir}" && ${commandLine} >> "${logPath}" 2>&1`
  );
  const extraEnvXml = Object.entries(envVars)
    .filter(([, v]) => Boolean(v))
    .map(
      ([k, v]) =>
        `    <key>${escapeXml(k)}</key>\n    <string>${escapeXml(v)}</string>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${MACOS_LAUNCHD_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-lc</string>
    <string>${escapedCmd}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${pathPrefix}/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
${extraEnvXml ? `${extraEnvXml}\n` : ""}  </dict>
  <key>StartInterval</key>
  <integer>3600</integer>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
`;
}

export function buildLinuxCronLine(
  webDir: string,
  logPath: string,
  nodeBinDir?: string,
  commandLine: string = "npm run pipeline"
): string {
  const pathExport = nodeBinDir ? `PATH="${nodeBinDir}:$PATH" ` : "";
  return `15 * * * * cd "${webDir}" && ${pathExport}${commandLine} >> "${logPath}" 2>&1 ${LINUX_CRON_MARKER}`;
}

function getPaths() {
  const runtimeRoot = getRuntimeRoot();
  const webDir = getWebDir();
  const dataDir = getDataDir();
  const metaDir = getMetaDir(dataDir);
  const logPath = path.join(metaDir, "scheduler.log");
  const vbsPath = path.join(metaDir, "run-pipeline-hidden.vbs");
  const trayConfigPath = path.join(metaDir, "tray-schedule.json");
  const compiledPipelinePath = path.join(
    webDir,
    "dist-workers",
    "run-scheduled-pipeline.cjs"
  );
  const plistPath = path.join(
    os.homedir(),
    "Library",
    "LaunchAgents",
    `${MACOS_LAUNCHD_LABEL}.plist`
  );
  return {
    runtimeRoot,
    webDir,
    dataDir,
    metaDir,
    logPath,
    vbsPath,
    trayConfigPath,
    compiledPipelinePath,
    plistPath,
  };
}

function readElectronTrayEnabled(trayConfigPath: string): boolean {
  try {
    if (!fs.existsSync(trayConfigPath)) return true; // enabled by default in desktop app
    const parsed = JSON.parse(fs.readFileSync(trayConfigPath, "utf-8"));
    return parsed.enabled !== false;
  } catch {
    return true;
  }
}

function writeElectronTrayEnabled(trayConfigPath: string, enabled: boolean): void {
  fs.mkdirSync(path.dirname(trayConfigPath), { recursive: true });
  fs.writeFileSync(
    trayConfigPath,
    JSON.stringify({ enabled, updatedAt: new Date().toISOString() }, null, 2),
    "utf-8"
  );
}

/** How the hourly task starts the pipeline from this install. */
function getCommandSpec(p: { runtimeRoot: string; dataDir: string; compiledPipelinePath: string }) {
  const nodeBinDir = path.dirname(process.execPath);
  const useCompiled = fs.existsSync(/*turbopackIgnore: true*/ p.compiledPipelinePath);
  const commandLine = useCompiled
    ? `"${process.execPath}" "${p.compiledPipelinePath}"`
    : "npm run pipeline";
  const packagedEnv: Record<string, string> = useCompiled
    ? {
        SHORTLISTED_PACKAGED: getPackagedMode() || "portable",
        SHORTLISTED_RUNTIME_DIR: p.runtimeRoot,
        SHORTLISTED_DATA_DIR: p.dataDir,
      }
    : {};
  return { nodeBinDir, commandLine, packagedEnv };
}

export function getLocalScheduleStatus(): LocalScheduleStatus {
  const { logPath, plistPath, trayConfigPath } = getPaths();

  if (isServerlessEnvironment()) {
    return {
      supported: false,
      unsupportedReason:
        "Local OS background scheduling is only available when Shortlisted runs on your own computer (not on Vercel/serverless).",
      os: process.platform,
      installed: false,
      enabled: false,
      taskLabel: "Cloud Runtime",
      scheduleDescription: "Unavailable on serverless hosting",
      logPath,
    };
  }

  if (getPackagedMode() === "electron") {
    const enabled = readElectronTrayEnabled(trayConfigPath);
    return {
      supported: true,
      os: process.platform,
      installed: true,
      enabled,
      taskLabel: "Shortlisted Desktop Tray",
      scheduleDescription:
        "Runs silently every hour from the system tray and starts at login when enabled.",
      logPath,
    };
  }

  if (process.platform === "win32") {
    const query = spawnSync(
      "schtasks",
      ["/Query", "/TN", WINDOWS_TASK_NAME, "/FO", "LIST"],
      { encoding: "utf-8", windowsHide: true }
    );
    const installed = query.status === 0;
    const stdout = (query.stdout || "").toLowerCase();
    const enabled = installed && !stdout.includes("disabled");

    return {
      supported: true,
      os: "windows",
      installed,
      enabled,
      taskLabel: `Windows Task Scheduler (${WINDOWS_TASK_NAME})`,
      scheduleDescription:
        "Runs silently every hour in the background and catches up automatically after sleep/reboot.",
      logPath,
    };
  }

  if (process.platform === "darwin") {
    const installed = fs.existsSync(plistPath);
    let enabled = false;
    if (installed) {
      const list = spawnSync("launchctl", ["list", MACOS_LAUNCHD_LABEL], {
        stdio: "ignore",
      });
      enabled = list.status === 0;
    }

    return {
      supported: true,
      os: "macos",
      installed,
      enabled: installed && enabled,
      taskLabel: `macOS LaunchAgent (${MACOS_LAUNCHD_LABEL})`,
      scheduleDescription:
        "Runs silently every hour in the background and at login via LaunchAgents.",
      logPath,
    };
  }

  if (process.platform === "linux") {
    const list = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    const installed =
      list.status === 0 && (list.stdout || "").includes(LINUX_CRON_MARKER);

    return {
      supported: true,
      os: "linux",
      installed,
      enabled: installed,
      taskLabel: "Linux Cron (Hourly)",
      scheduleDescription:
        "Runs silently every hour via your user crontab and catches up on missed windows.",
      logPath,
    };
  }

  return {
    supported: false,
    unsupportedReason: `Unsupported OS (${process.platform}) for automatic task registration.`,
    os: process.platform,
    installed: false,
    enabled: false,
    taskLabel: process.platform,
    scheduleDescription: "Manual execution only",
    logPath,
  };
}

export function registerLocalSchedule(): {
  success: boolean;
  error?: string;
  status: LocalScheduleStatus;
} {
  if (isServerlessEnvironment()) {
    return {
      success: false,
      error: "Cannot register a local OS task in a serverless environment.",
      status: getLocalScheduleStatus(),
    };
  }

  const {
    runtimeRoot,
    webDir,
    dataDir,
    metaDir,
    logPath,
    vbsPath,
    trayConfigPath,
    compiledPipelinePath,
    plistPath,
  } = getPaths();
  fs.mkdirSync(metaDir, { recursive: true });

  if (getPackagedMode() === "electron") {
    writeElectronTrayEnabled(trayConfigPath, true);
    return { success: true, status: getLocalScheduleStatus() };
  }

  const { nodeBinDir, commandLine, packagedEnv } = getCommandSpec({
    runtimeRoot,
    dataDir,
    compiledPipelinePath,
  });

  if (process.platform === "win32") {
    fs.writeFileSync(
      vbsPath,
      buildWindowsVbsScript(webDir, logPath, commandLine, packagedEnv),
      "utf-8"
    );
    const taskRun = `wscript.exe "${vbsPath}"`;
    const createRes = spawnSync(
      "schtasks",
      [
        "/Create",
        "/TN",
        WINDOWS_TASK_NAME,
        "/TR",
        taskRun,
        "/SC",
        "HOURLY",
        "/MO",
        "1",
        "/F",
      ],
      { encoding: "utf-8", windowsHide: true }
    );

    if (createRes.status !== 0) {
      return {
        success: false,
        error:
          (createRes.stderr || createRes.stdout || "").trim() ||
          "Failed to register Windows Scheduled Task.",
        status: getLocalScheduleStatus(),
      };
    }

    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "darwin") {
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    fs.writeFileSync(
      plistPath,
      buildMacOsLaunchdPlist(webDir, logPath, nodeBinDir, commandLine, packagedEnv),
      "utf-8"
    );
    spawnSync("launchctl", ["unload", "-w", plistPath], { stdio: "ignore" });
    const loadRes = spawnSync("launchctl", ["load", "-w", plistPath], {
      encoding: "utf-8",
    });

    if (loadRes.status !== 0) {
      return {
        success: false,
        error:
          (loadRes.stderr || loadRes.stdout || "").trim() ||
          "Failed to load macOS LaunchAgent.",
        status: getLocalScheduleStatus(),
      };
    }

    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "linux") {
    const existingRes = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    const existingLines =
      existingRes.status === 0
        ? (existingRes.stdout || "")
            .split(/\r?\n/)
            .filter((line) => line.trim() && !line.includes(LINUX_CRON_MARKER))
        : [];
    existingLines.push(buildLinuxCronLine(webDir, logPath, nodeBinDir, commandLine));
    const writeRes = spawnSync("crontab", ["-"], {
      input: existingLines.join("\n") + "\n",
      encoding: "utf-8",
    });

    if (writeRes.status !== 0) {
      return {
        success: false,
        error:
          (writeRes.stderr || writeRes.stdout || "").trim() ||
          "Failed to update user crontab (is cron installed?).",
        status: getLocalScheduleStatus(),
      };
    }

    return { success: true, status: getLocalScheduleStatus() };
  }

  return {
    success: false,
    error: `Unsupported OS: ${process.platform}`,
    status: getLocalScheduleStatus(),
  };
}

export function unregisterLocalSchedule(): {
  success: boolean;
  error?: string;
  status: LocalScheduleStatus;
} {
  if (isServerlessEnvironment()) {
    return { success: true, status: getLocalScheduleStatus() };
  }

  const { plistPath, trayConfigPath } = getPaths();

  if (getPackagedMode() === "electron") {
    writeElectronTrayEnabled(trayConfigPath, false);
    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "win32") {
    spawnSync("schtasks", ["/Delete", "/TN", WINDOWS_TASK_NAME, "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    removeLegacySchedule();
    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "darwin") {
    removeLegacySchedule();
    if (fs.existsSync(plistPath)) {
      spawnSync("launchctl", ["unload", "-w", plistPath], { stdio: "ignore" });
      try {
        fs.unlinkSync(plistPath);
      } catch {}
    }
    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "linux") {
    const existingRes = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    if (existingRes.status === 0) {
      const filtered = (existingRes.stdout || "")
        .split(/\r?\n/)
        .filter(
          (line) =>
            line.trim() && !line.includes(LINUX_CRON_MARKER) && !line.includes(LEGACY_LINUX_CRON_MARKER)
        );
      spawnSync("crontab", ["-"], {
        input: filtered.length ? filtered.join("\n") + "\n" : "",
        encoding: "utf-8",
      });
    }
    return { success: true, status: getLocalScheduleStatus() };
  }

  return { success: true, status: getLocalScheduleStatus() };
}

function legacyPlistPath(): string {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${LEGACY_MACOS_LAUNCHD_LABEL}.plist`);
}

/** The pre-rename hourly task, if this computer still has one: whether it is switched on. */
export function findLegacySchedule(): { enabled: boolean } | null {
  if (isServerlessEnvironment()) return null;
  if (process.platform === "win32") {
    const query = spawnSync("schtasks", ["/Query", "/TN", LEGACY_WINDOWS_TASK_NAME, "/FO", "LIST"], {
      encoding: "utf-8",
      windowsHide: true,
    });
    if (query.status !== 0) return null;
    return { enabled: !(query.stdout || "").toLowerCase().includes("disabled") };
  }
  if (process.platform === "darwin") {
    if (!fs.existsSync(legacyPlistPath())) return null;
    const list = spawnSync("launchctl", ["list", LEGACY_MACOS_LAUNCHD_LABEL], { stdio: "ignore" });
    return { enabled: list.status === 0 };
  }
  if (process.platform === "linux") {
    const list = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    return list.status === 0 && (list.stdout || "").includes(LEGACY_LINUX_CRON_MARKER)
      ? { enabled: true }
      : null;
  }
  return null;
}

/** Removes the pre-rename hourly task (no-op when there is none). */
export function removeLegacySchedule(): void {
  if (process.platform === "win32") {
    spawnSync("schtasks", ["/Delete", "/TN", LEGACY_WINDOWS_TASK_NAME, "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  if (process.platform === "darwin") {
    const plist = legacyPlistPath();
    if (fs.existsSync(plist)) {
      spawnSync("launchctl", ["unload", "-w", plist], { stdio: "ignore" });
      try {
        fs.unlinkSync(plist);
      } catch {}
    }
    return;
  }
  if (process.platform === "linux") {
    const existing = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    if (existing.status !== 0 || !(existing.stdout || "").includes(LEGACY_LINUX_CRON_MARKER)) return;
    const kept = (existing.stdout || "")
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.includes(LEGACY_LINUX_CRON_MARKER));
    spawnSync("crontab", ["-"], { input: kept.length ? kept.join("\n") + "\n" : "", encoding: "utf-8" });
  }
}

/** After re-registering a task the user had switched off, switch it off again. */
function keepSwitchedOff(): void {
  if (process.platform === "win32") {
    spawnSync("schtasks", ["/Change", "/TN", WINDOWS_TASK_NAME, "/DISABLE"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else if (process.platform === "darwin") {
    spawnSync("launchctl", ["unload", "-w", getPaths().plistPath], { stdio: "ignore" });
  }
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(/*turbopackIgnore: true*/ file, "utf-8");
  } catch {
    return null;
  }
}

function decodeXml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * True when the registered hourly task runs exactly what registerLocalSchedule() would set up
 * now; false when it points at old folders or an old command. Null when there is no task.
 */
export function isLocalScheduleCurrent(): boolean | null {
  const status = getLocalScheduleStatus();
  if (!status.supported || !status.installed) return null;
  const paths = getPaths();
  const { webDir, logPath, vbsPath, plistPath } = paths;
  const { nodeBinDir, commandLine, packagedEnv } = getCommandSpec(paths);

  if (process.platform === "win32") {
    const expected = buildWindowsVbsScript(webDir, logPath, commandLine, packagedEnv);
    if (readText(vbsPath) !== expected) return false;
    const xml = spawnSync("schtasks", ["/Query", "/TN", WINDOWS_TASK_NAME, "/XML"], {
      encoding: "utf-8",
      windowsHide: true,
    });
    if (xml.status !== 0) return false;
    return decodeXml(xml.stdout || "").toLowerCase().includes(vbsPath.toLowerCase());
  }
  if (process.platform === "darwin") {
    return readText(plistPath) === buildMacOsLaunchdPlist(webDir, logPath, nodeBinDir, commandLine, packagedEnv);
  }
  if (process.platform === "linux") {
    const list = spawnSync("crontab", ["-l"], { encoding: "utf-8" });
    const expected = buildLinuxCronLine(webDir, logPath, nodeBinDir, commandLine);
    return (list.stdout || "").split(/\r?\n/).some((line) => line === expected);
  }
  return null;
}

/**
 * Startup step: re-registers the hourly task when it no longer matches this install, e.g. the
 * private folder holding its script and log moved (.jobtrack → .shortlisted), the app-data
 * folder was renamed, or the install moved. A task the user switched off stays off.
 */
export function refreshLocalScheduleIfStale(): { refreshed: boolean; error?: string } {
  if (isServerlessEnvironment() || getPackagedMode() === "electron") return { refreshed: false };
  if (isLocalScheduleCurrent() !== false) return { refreshed: false };
  const wasEnabled = getLocalScheduleStatus().enabled;
  const result = registerLocalSchedule();
  if (!result.success) return { refreshed: false, error: result.error };
  if (!wasEnabled) keepSwitchedOff();
  return { refreshed: true };
}

/**
 * Startup step for installs from before the rename: replaces the old "JobTrack" hourly task
 * with one under the new name that runs this version (new paths and env names). The old task
 * is removed only after the new one is registered, so a failure leaves the schedule running.
 * A task the user had switched off stays off.
 */
export function migrateLegacySchedule(): { migrated: boolean; error?: string } {
  if (isServerlessEnvironment() || getPackagedMode() === "electron") return { migrated: false };
  const legacy = findLegacySchedule();
  if (!legacy) return { migrated: false };

  const result = registerLocalSchedule();
  if (!result.success) return { migrated: false, error: result.error };
  if (!legacy.enabled) keepSwitchedOff();
  removeLegacySchedule();
  return { migrated: true };
}

/**
 * Spawns run-scheduled-pipeline.ts detached in the background (for Run Now or startup catch-up).
 */
export function triggerPipelineBackground(
  force = false,
  options: { firstRun?: boolean } = {}
): {
  started: boolean;
  pid?: number;
  error?: string;
} {
  if (isServerlessEnvironment()) {
    return { started: false, error: "Not available in serverless runtime." };
  }

  const { webDir, metaDir, logPath, compiledPipelinePath } = getPaths();
  fs.mkdirSync(metaDir, { recursive: true });
  const tsxCli = path.join(webDir, "node_modules", "tsx", "dist", "cli.mjs");
  const scriptPath = path.join(webDir, "scripts", "run-scheduled-pipeline.ts");

  const flags = [...(force ? ["--force"] : []), ...(options.firstRun ? ["--first-run"] : [])];
  let cmd = "npx";
  let args: string[] = ["tsx", scriptPath, ...flags];
  const canRunSource = fs.existsSync(/*turbopackIgnore: true*/ scriptPath) && fs.existsSync(/*turbopackIgnore: true*/ tsxCli);
  if (shouldUseCompiledWorker(compiledPipelinePath, webDir, canRunSource)) {
    cmd = process.execPath;
    args = [compiledPipelinePath, ...flags];
  } else {
    if (!fs.existsSync(scriptPath)) {
      return { started: false, error: "Pipeline script not found." };
    }
    if (fs.existsSync(tsxCli)) {
      cmd = process.execPath;
      args = [tsxCli, scriptPath, ...flags];
    }
  }

  const outFd = fs.openSync(/*turbopackIgnore: true*/ logPath, "a");

  const child = spawn(/*turbopackIgnore: true*/ cmd, args, {
    cwd: webDir,
    env: {
      ...process.env,
      ...(getPackagedMode() === "electron" ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    },
    detached: true,
    stdio: ["ignore", outFd, outFd],
    windowsHide: true,
    shell: process.platform === "win32" && cmd === "npx",
  });
  child.unref();

  return { started: true, pid: child.pid };
}
