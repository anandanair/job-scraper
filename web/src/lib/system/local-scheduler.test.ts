import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spawnSync = vi.fn();
vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  return { ...actual, spawnSync: (...args: unknown[]) => spawnSync(...args) };
});

import {
  findLegacySchedule,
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
