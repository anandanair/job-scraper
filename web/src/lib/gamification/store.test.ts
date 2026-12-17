import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  settings: { habit_state: {} as Record<string, unknown>, daily_apply_goal: 3 } as Record<string, unknown>,
  appliedCount: 0,
  writes: 0,
}));

vi.mock("@/lib/supabase/queries", () => ({
  getAppSettings: vi.fn(async () => {
    // Simulate network latency so unserialized updates would interleave.
    await new Promise((r) => setTimeout(r, 5));
    return structuredClone(db.settings);
  }),
  getAppliedTodaySummary: vi.fn(async () => ({
    count: db.appliedCount,
    todayKey: "2026-12-18",
    jobs: [],
  })),
  updateAppSettings: vi.fn(async (patch: Record<string, unknown>) => {
    await new Promise((r) => setTimeout(r, 5));
    db.settings = { ...db.settings, ...structuredClone(patch) };
    db.writes += 1;
  }),
}));

import { applyHabitEvent } from "./store";

describe("habit store", () => {
  beforeEach(() => {
    db.settings = { habit_state: {}, daily_apply_goal: 3 };
    db.appliedCount = 0;
    db.writes = 0;
  });

  it("keeps every concurrent triage review", async () => {
    await Promise.all([
      applyHabitEvent({ type: "triage_reviewed", count: 1 }),
      applyHabitEvent({ type: "triage_reviewed", count: 1 }),
      applyHabitEvent({ type: "triage_reviewed", count: 1 }),
    ]);
    const state = db.settings.habit_state as { triage_count_today: number; total_reviews: number };
    expect(state.triage_count_today).toBe(3);
    expect(state.total_reviews).toBe(3);
  });

  it("saves a sync only when the streak changed", async () => {
    await applyHabitEvent({ type: "sync" });
    const writesAfterFirstSync = db.writes;

    await applyHabitEvent({ type: "sync" });
    expect(db.writes).toBe(writesAfterFirstSync);

    // An application made outside Home: the next sync advances and saves the streak.
    db.appliedCount = 1;
    await applyHabitEvent({ type: "sync" });
    const state = db.settings.habit_state as { current_streak: number; last_completed_date: string };
    expect(state.current_streak).toBe(1);
    expect(state.last_completed_date).toBe("2026-12-18");
    expect(db.writes).toBe(writesAfterFirstSync + 1);
  });

  it("keeps working after a failed update", async () => {
    const queries = await import("@/lib/supabase/queries");
    vi.mocked(queries.updateAppSettings).mockRejectedValueOnce(new Error("offline"));
    await expect(applyHabitEvent({ type: "triage_reviewed", count: 1 })).rejects.toThrow("offline");
    await applyHabitEvent({ type: "triage_reviewed", count: 1 });
    expect((db.settings.habit_state as { triage_count_today: number }).triage_count_today).toBe(1);
  });
});
