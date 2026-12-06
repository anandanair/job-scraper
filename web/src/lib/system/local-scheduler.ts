import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { resolveRepoRoot } from "@/lib/system/releases";

export const WINDOWS_TASK_NAME = "JobTrack-Hourly-Pipeline";
export const MACOS_LAUNCHD_LABEL = "com.jobtrack.pipeline";
export const LINUX_CRON_MARKER = "# JobTrack-Hourly-Pipeline";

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

export function buildWindowsVbsScript(webDir: string, logPath: string): string {
  const escapedLog = logPath.replace(/"/g, '""');
  const escapedWebDir = webDir.replace(/"/g, '""');
  return [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.CurrentDirectory = "${escapedWebDir}"`,
    `WshShell.Run "cmd /c npm run pipeline >> ""${escapedLog}"" 2>&1", 0, False`,
    "",
  ].join("\r\n");
}

export function buildMacOsLaunchdPlist(
  webDir: string,
  logPath: string,
  nodeBinDir?: string
): string {
  const pathPrefix = nodeBinDir ? `${nodeBinDir}:` : "";
  const escapedCmd = `cd "${webDir}" && npm run pipeline >> "${logPath}" 2>&1`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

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
  </dict>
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
  nodeBinDir?: string
): string {
  const pathExport = nodeBinDir ? `PATH="${nodeBinDir}:$PATH" ` : "";
  return `15 * * * * cd "${webDir}" && ${pathExport}npm run pipeline >> "${logPath}" 2>&1 ${LINUX_CRON_MARKER}`;
}

function getPaths() {
  const repoRoot = resolveRepoRoot();
  const webDir = path.join(repoRoot, "web");
  const metaDir = path.join(repoRoot, ".jobtrack");
  const logPath = path.join(metaDir, "scheduler.log");
  const vbsPath = path.join(metaDir, "run-pipeline-hidden.vbs");
  const plistPath = path.join(
    os.homedir(),
    "Library",
    "LaunchAgents",
    `${MACOS_LAUNCHD_LABEL}.plist`
  );
  return { repoRoot, webDir, metaDir, logPath, vbsPath, plistPath };
}

export function getLocalScheduleStatus(): LocalScheduleStatus {
  const { logPath, plistPath } = getPaths();

  if (isServerlessEnvironment()) {
    return {
      supported: false,
      unsupportedReason:
        "Local OS background scheduling is only available when JobTrack runs on your own computer (not on Vercel/serverless).",
      os: process.platform,
      installed: false,
      enabled: false,
      taskLabel: "Cloud Runtime",
      scheduleDescription: "Unavailable on serverless hosting",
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

  const { webDir, metaDir, logPath, vbsPath, plistPath } = getPaths();
  fs.mkdirSync(metaDir, { recursive: true });
  const nodeBinDir = path.dirname(process.execPath);

  if (process.platform === "win32") {
    fs.writeFileSync(vbsPath, buildWindowsVbsScript(webDir, logPath), "utf-8");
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
      buildMacOsLaunchdPlist(webDir, logPath, nodeBinDir),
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
    existingLines.push(buildLinuxCronLine(webDir, logPath, nodeBinDir));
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

  const { plistPath } = getPaths();

  if (process.platform === "win32") {
    spawnSync("schtasks", ["/Delete", "/TN", WINDOWS_TASK_NAME, "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return { success: true, status: getLocalScheduleStatus() };
  }

  if (process.platform === "darwin") {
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
        .filter((line) => line.trim() && !line.includes(LINUX_CRON_MARKER));
      spawnSync("crontab", ["-"], {
        input: filtered.length ? filtered.join("\n") + "\n" : "",
        encoding: "utf-8",
      });
    }
    return { success: true, status: getLocalScheduleStatus() };
  }

  return { success: true, status: getLocalScheduleStatus() };
}

/**
 * Spawns run-scheduled-pipeline.ts detached in the background (for Run Now or startup catch-up).
 */
export function triggerPipelineBackground(force = false): {
  started: boolean;
  pid?: number;
  error?: string;
} {
  if (isServerlessEnvironment()) {
    return { started: false, error: "Not available in serverless runtime." };
  }

  const { webDir, metaDir, logPath } = getPaths();
  fs.mkdirSync(metaDir, { recursive: true });
  const tsxCli = path.join(webDir, "node_modules", "tsx", "dist", "cli.mjs");
  const scriptPath = path.join(webDir, "scripts", "run-scheduled-pipeline.ts");

  if (!fs.existsSync(scriptPath)) {
    return { started: false, error: "Pipeline script not found." };
  }

  const outFd = fs.openSync(logPath, "a");
  const args = fs.existsSync(tsxCli)
    ? [tsxCli, scriptPath, ...(force ? ["--force"] : [])]
    : ["tsx", scriptPath, ...(force ? ["--force"] : [])];
  const cmd = fs.existsSync(tsxCli) ? process.execPath : "npx";

  const child = spawn(cmd, args, {
    cwd: webDir,
    detached: true,
    stdio: ["ignore", outFd, outFd],
    windowsHide: true,
    shell: process.platform === "win32" && cmd === "npx",
  });
  child.unref();

  return { started: true, pid: child.pid };
}
