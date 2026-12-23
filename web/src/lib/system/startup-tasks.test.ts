import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  packagedMode: vi.fn(),
  trigger: vi.fn(),
  evaluate: vi.fn(),
  loadSettings: vi.fn(),
  resumePhone: vi.fn(),
}));

vi.mock("@/lib/paths", () => ({ getPackagedMode: mocks.packagedMode }));
vi.mock("@/lib/schedule-utils", () => ({ evaluateSchedule: mocks.evaluate }));
vi.mock("@/lib/system/local-scheduler", () => ({ triggerPipelineBackground: mocks.trigger }));
vi.mock("@/lib/phone-access/service", () => ({ resumePhoneAccessOnStartup: mocks.resumePhone }));
vi.mock("@/utils/supabase/server", () => {
  const query = {
    from: () => query,
    select: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: () => mocks.loadSettings(),
  };
  return { isSupabaseConfigured: () => true, createSupabaseStaticClient: () => query };
});

import {
  CATCH_UP_DELAY_MS,
  resumePhoneAccessInBackground,
  scheduleMissedRunCatchUp,
} from "./startup-tasks";

const due = { setup_completed: true, automation_mode: "local" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.packagedMode.mockReturnValue(null);
  mocks.trigger.mockReturnValue({ started: true, pid: 1 });
  mocks.evaluate.mockReturnValue({ shouldRun: true });
  mocks.loadSettings.mockResolvedValue({ data: due });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("scheduleMissedRunCatchUp", () => {
  it("leaves the check to the desktop app", async () => {
    mocks.packagedMode.mockReturnValue("electron");
    scheduleMissedRunCatchUp();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS * 10);
    expect(mocks.loadSettings).not.toHaveBeenCalled();
    expect(mocks.trigger).not.toHaveBeenCalled();
  });

  it.each([null, "portable"])("waits, then runs a missed search once (mode %s)", async (mode) => {
    mocks.packagedMode.mockReturnValue(mode);
    scheduleMissedRunCatchUp();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS - 1);
    expect(mocks.loadSettings).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS * 10);
    expect(mocks.trigger).toHaveBeenCalledTimes(1);
    expect(mocks.trigger).toHaveBeenCalledWith(false);
  });

  it.each([
    ["another automation mode", { ...due, automation_mode: "manual" }],
    ["unfinished setup", { ...due, setup_completed: false }],
    ["no settings", null],
  ])("doesn't run with %s", async (_name, settings) => {
    mocks.loadSettings.mockResolvedValue({ data: settings });
    scheduleMissedRunCatchUp();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS);
    expect(mocks.loadSettings).toHaveBeenCalled();
    expect(mocks.trigger).not.toHaveBeenCalled();
  });

  it("doesn't run when no search is due", async () => {
    mocks.evaluate.mockReturnValue({ shouldRun: false });
    scheduleMissedRunCatchUp();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS);
    expect(mocks.evaluate).toHaveBeenCalled();
    expect(mocks.trigger).not.toHaveBeenCalled();
  });

  it("only warns when the settings can't be read", async () => {
    mocks.loadSettings.mockRejectedValue(new Error("offline"));
    scheduleMissedRunCatchUp();
    await vi.advanceTimersByTimeAsync(CATCH_UP_DELAY_MS);
    expect(console.warn).toHaveBeenCalledWith(expect.any(String), "offline");
  });
});

describe("resumePhoneAccessInBackground", () => {
  it("only warns when phone access can't start", async () => {
    mocks.resumePhone.mockRejectedValue(new Error("port busy"));
    expect(resumePhoneAccessInBackground()).toBeUndefined();
    await vi.waitFor(() =>
      expect(console.warn).toHaveBeenCalledWith(expect.any(String), "port busy")
    );
  });
});
