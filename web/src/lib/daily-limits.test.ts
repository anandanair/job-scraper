import { describe, expect, it } from "vitest";
import { dailyResumes, DEFAULT_DAILY_RESUMES, legacyPerRunBatch, remainingToday, startOfTodayIso } from "./daily-limits";

it("dailyResumes prefers the saved number, then the old per-run one × 6, then the default", () => {
  expect(dailyResumes({ max_jobs_per_search: { daily_resumes: 5 }, jobs_to_customize_per_run: 2 })).toBe(5);
  expect(dailyResumes({ jobs_to_customize_per_run: 1 })).toBe(6);
  expect(dailyResumes({ max_jobs_per_search: { daily_resumes: 0 } })).toBe(DEFAULT_DAILY_RESUMES);
  expect(dailyResumes(null)).toBe(DEFAULT_DAILY_RESUMES);
});

describe("legacyPerRunBatch", () => {
  it("splits a daily number across 6 runs, at least 1", () => {
    expect(legacyPerRunBatch(20)).toBe(4);
    expect(legacyPerRunBatch(1)).toBe(1);
  });
});

describe("startOfTodayIso", () => {
  it("returns local midnight in the zone as UTC", () => {
    // 2026-12-18 10:30 UTC is 18:30 in Singapore (UTC+8) -> midnight there is 2026-12-17T16:00Z
    expect(startOfTodayIso("Asia/Singapore", new Date("2026-12-18T10:30:00Z"))).toBe("2026-12-17T16:00:00.000Z");
    // 2026-12-18 03:00 UTC is 22:00 on Dec 17 in New York (UTC-5) -> midnight 2026-12-17T05:00Z
    expect(startOfTodayIso("America/New_York", new Date("2026-12-18T03:00:00Z"))).toBe("2026-12-17T05:00:00.000Z");
    expect(startOfTodayIso("UTC", new Date("2026-12-18T23:59:59Z"))).toBe("2026-12-18T00:00:00.000Z");
    // The clocks changed at night: midnight was still in summer time.
    expect(startOfTodayIso("Europe/London", new Date("2026-10-25T12:00:00Z"))).toBe("2026-10-24T23:00:00.000Z");
  });
});

describe("remainingToday", () => {
  it("never goes below zero", () => {
    expect(remainingToday(20, 12)).toBe(8);
    expect(remainingToday(20, 25)).toBe(0);
  });
});
