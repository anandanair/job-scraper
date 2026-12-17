import { describe, expect, it } from "vitest";
import type { Job } from "@/types";
import {
  buildHeatmap,
  buildProgressFunnel,
  heatLevel,
  nextMilestone,
  startOfWeekKey,
  summarizeWeek,
  weekdayIndex,
} from "./analytics";

const job = (partial: Partial<Job>): Job => ({ job_id: Math.random().toString(), ...partial }) as Job;

describe("analytics helpers", () => {
  it("finds weekday and week start (Monday first)", () => {
    expect(weekdayIndex("2026-12-14")).toBe(0); // Monday
    expect(weekdayIndex("2026-12-20")).toBe(6); // Sunday
    expect(startOfWeekKey("2026-12-17")).toBe("2026-12-14");
  });

  it("grades heat levels against the daily goal", () => {
    expect(heatLevel(0, 3)).toBe(0);
    expect(heatLevel(2, 3)).toBe(1);
    expect(heatLevel(3, 3)).toBe(2);
    expect(heatLevel(6, 3)).toBe(3);
  });

  it("builds a heatmap ending this week with future days hidden", () => {
    const byDay = new Map([["2026-12-16", 3]]);
    const grid = buildHeatmap(byDay, "2026-12-17", 4, 3);
    expect(grid).toHaveLength(4);
    const last = grid[3];
    expect(last[0].date).toBe("2026-12-14");
    expect(last[2]).toMatchObject({ date: "2026-12-16", count: 3, level: 2 });
    expect(last[3].level).toBe(0);
    expect(last[4].level).toBe(-1);
    expect(grid[0][0].date).toBe("2026-11-23");
  });

  it("summarizes this week vs last week", () => {
    const byDay = new Map([
      ["2026-12-14", 3],
      ["2026-12-15", 1],
      ["2026-12-13", 2],
      ["2026-12-07", 4],
      ["2026-12-06", 9],
    ]);
    const week = summarizeWeek(byDay, "2026-12-17", 3);
    expect(week.thisWeek).toBe(4);
    expect(week.lastWeek).toBe(6);
    expect(week.goalDays).toBe(1);
    expect(week.days.filter((d) => d.future)).toHaveLength(3);
  });

  it("works out how far applications got", () => {
    const funnel = buildProgressFunnel([
      job({ status: "applied" }),
      job({ status: "rejected" }),
      job({
        status: "interviewing",
        application_steps: [{ id: "1", type: "final_round", at: "2026-12-01", done: true, created_at: "" }],
      }),
      job({ status: "accepted" }),
      job({
        status: "applied",
        application_steps: [{ id: "2", type: "follow_up", at: "2026-12-01", done: true, created_at: "" }],
      }),
      job({ status: "new" }),
    ]);
    expect(funnel).toEqual({ applied: 5, heardBack: 3, interviewed: 2, finalRound: 2, offer: 1 });
  });

  it("picks the next milestone", () => {
    expect(nextMilestone(0)).toEqual({ target: 1, previous: 0 });
    expect(nextMilestone(18)).toEqual({ target: 25, previous: 10 });
    expect(nextMilestone(1200).target).toBe(1500);
  });
});
