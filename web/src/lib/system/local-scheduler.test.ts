import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spawnSync = vi.fn();
vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  return { ...actual, spawnSync: (...args: unknown[]) => spawnSync(...args) };
});

import fs from "fs";
import os from "os";
import path from "path";
import {
  findLegacySchedule,
  isLocalScheduleCurrent,
  refreshLocalScheduleIfStale,
  LEGACY_LINUX_CRON_MARKER,
  LEGACY_WINDOWS_TASK_NAME,
  LINUX_CRON_MARKER,
  WINDOWS_TASK_NAME,
} from "./local-scheduler";

const realPlatform = process.platform;
function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
}

beforeEach(() => {
  spawnSync.mockReset();
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", "");
  vi.stubEnv("NETLIFY", "");
});

afterEach(() => {
  setPlatform(realPlatform);
  vi.unstubAllEnvs();
});

describe("pre-rename schedule detection", () => {
  it("uses the new names for new schedules", () => {
    expect(WINDOWS_TASK_NAME).toBe("Shortlisted-Hourly-Pipeline");
    expect(LINUX_CRON_MARKER).toBe("# Shortlisted-Hourly-Pipeline");
  });

  it("finds the old Windows task and whether it is switched on", () => {
    setPlatform("win32");
    spawnSync.mockReturnValue({ status: 0, stdout: `TaskName: \\${LEGACY_WINDOWS_TASK_NAME}\nStatus: Ready\n` });
    expect(findLegacySchedule()).toEqual({ enabled: true });
    expect(spawnSync.mock.calls[0][1]).toContain(LEGACY_WINDOWS_TASK_NAME);

    spawnSync.mockReturnValue({ status: 0, stdout: "Status: Disabled\n" });
    expect(findLegacySchedule()).toEqual({ enabled: false });

    spawnSync.mockReturnValue({ status: 1, stdout: "" });
    expect(findLegacySchedule()).toBeNull();
  });

  it("finds the old cron line on Linux", () => {
    setPlatform("linux");
    spawnSync.mockReturnValue({ status: 0, stdout: `0 * * * * cd /x && npm run pipeline ${LEGACY_LINUX_CRON_MARKER}\n` });
    expect(findLegacySchedule()).toEqual({ enabled: true });

    spawnSync.mockReturnValue({ status: 0, stdout: `0 * * * * run ${LINUX_CRON_MARKER}\n` });
    expect(findLegacySchedule()).toBeNull();
  });

  it("does nothing on serverless hosts", () => {
    vi.stubEnv("VERCEL", "1");
    expect(findLegacySchedule()).toBeNull();
    expect(spawnSync).not.toHaveBeenCalled();
  });
});

describe("hourly task refresh after folders move", () => {
  let dataDir: string;
  let crontab: string;

  beforeEach(() => {
    setPlatform("linux");
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-sched-"));
    vi.stubEnv("SHORTLISTED_DATA_DIR", dataDir);
    crontab = "";
    spawnSync.mockImplementation((cmd: string, args: string[], opts?: { input?: string }) => {
      if (cmd === "crontab" && args[0] === "-l") return { status: 0, stdout: crontab };
      if (cmd === "crontab" && args[0] === "-") {
        crontab = opts?.input ?? "";
        return { status: 0, stdout: "" };
      }
      return { status: 0, stdout: "" };
    });
  });

  afterEach(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("leaves things alone when there is no task", () => {
    expect(isLocalScheduleCurrent()).toBeNull();
    expect(refreshLocalScheduleIfStale()).toEqual({ refreshed: false });
  });

  it("re-registers a task that still logs into the old private folder", () => {
    crontab = `0 * * * * cd /x && npm run pipeline >> "${path.join(dataDir, ".jobtrack", "scheduler.log")}" 2>&1 ${LINUX_CRON_MARKER}\n`;
    expect(isLocalScheduleCurrent()).toBe(false);

    expect(refreshLocalScheduleIfStale()).toEqual({ refreshed: true });
    expect(crontab).toContain(path.join(dataDir, ".shortlisted", "scheduler.log"));
    expect(crontab.split("\n").filter((l) => l.includes(LINUX_CRON_MARKER))).toHaveLength(1);

    // Now current: the next start doesn't touch it.
    expect(isLocalScheduleCurrent()).toBe(true);
    expect(refreshLocalScheduleIfStale()).toEqual({ refreshed: false });
  });
});
