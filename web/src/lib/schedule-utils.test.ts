import { describe, expect, it } from "vitest";
import { evaluateSchedule, isValidTimezone } from "./schedule-utils";

const sgt = { schedule_timezone: "Asia/Singapore", schedule_hour: 19, schedule_minute: 0 };
const at = (iso: string) => new Date(iso);

describe("evaluateSchedule", () => {
  it("runs at the evening window after a manual morning scrape (regression: midnight drift)", () => {
    // Manual scrape 10:00 SGT (02:00Z); evaluate at 19:00 SGT the same day.
    const r = evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-10T02:00:00Z" }, "schedule", at("2026-12-10T11:00:00Z"));
    expect(r.shouldRun).toBe(true);
  });

  it("does not run again after midnight once the evening window ran", () => {
    const r = evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-10T11:05:00Z" }, "schedule", at("2026-12-10T16:12:00Z"));
    expect(r.shouldRun).toBe(false);
  });

  it("runs the next evening after a post-midnight catch-up", () => {
    // Catch-up ran 00:12 SGT on the 11th; the 19:00 window on the 11th must still run.
    const r = evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-10T16:12:00Z" }, "schedule", at("2026-12-11T11:00:00Z"));
    expect(r.shouldRun).toBe(true);
  });

  it("catches up a missed window", () => {
    const r = evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-08T11:00:00Z" }, "schedule", at("2026-12-10T03:00:00Z"));
    expect(r.shouldRun).toBe(true);
    expect(r.reason).toMatch(/Catch-up/);
  });

  it("respects the 4h minimum spacing", () => {
    const r = evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-10T09:30:00Z" }, "schedule", at("2026-12-10T11:00:00Z"));
    expect(r.shouldRun).toBe(false);
    expect(r.reason).toMatch(/4h spacing/);
  });

  it("runs immediately on first use and on manual dispatch", () => {
    expect(evaluateSchedule({ ...sgt }, "schedule", at("2026-12-10T03:00:00Z")).shouldRun).toBe(true);
    expect(
      evaluateSchedule({ ...sgt, last_scraped_at: "2026-12-10T02:59:00Z" }, "workflow_dispatch", at("2026-12-10T03:00:00Z")).shouldRun
    ).toBe(true);
  });

  it("resolves yesterday's window correctly across a DST change", () => {
    // New York springs forward on 2027-03-14. Target 01:30; last run 01:35 EDT/EST on the 14th.
    const r = evaluateSchedule(
      { schedule_timezone: "America/New_York", schedule_hour: 1, schedule_minute: 30, last_scraped_at: "2027-03-14T06:35:00Z" },
      "schedule",
      at("2027-03-15T05:00:00Z")
    );
    expect(r.shouldRun).toBe(false);
  });
});

describe("isValidTimezone", () => {
  it("validates IANA zones", () => {
    expect(isValidTimezone("Asia/Singapore")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
  });
});
