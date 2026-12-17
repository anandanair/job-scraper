import { describe, expect, it } from "vitest";
import { GAMIFICATION_CONFIG, normalizeGameState, reduceGameState } from "./index";

describe("gamification engine", () => {
  it("hydrates default 1 Life and migrates legacy streak_freezes_left", () => {
    const fresh = normalizeGameState({}, "2026-12-17");
    expect(fresh.lives).toBe(GAMIFICATION_CONFIG.lives.defaultLives);
    expect(fresh.current_streak).toBe(0);

    const legacy = normalizeGameState(
      { current_streak: 4, streak_freezes_left: 0 },
      "2026-12-17",
    );
    expect(legacy.lives).toBe(0);
    expect(legacy.current_streak).toBe(4);
  });

  it("advances streak on >= 1 application regardless of a higher daily goal", () => {
    const res = reduceGameState({
      rawState: {},
      appliedTodayCount: 1,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "apply_submitted" },
    });

    expect(res.state.current_streak).toBe(1);
    expect(res.state.longest_streak).toBe(1);
    expect(res.state.last_completed_date).toBe("2026-12-17");
    expect(res.rewards.streakAdvanced).toBe(true);
    expect(res.rewards.dailyGoalJustCompleted).toBe(false);
    expect(res.rewards.xpEarned).toBe(GAMIFICATION_CONFIG.xp.perApply);

    // Second apply same day shouldn't double-increment streak
    const second = reduceGameState({
      rawState: res.state,
      appliedTodayCount: 3,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "apply_submitted" },
    });
    expect(second.state.current_streak).toBe(1);
    expect(second.rewards.streakAdvanced).toBe(false);
    expect(second.rewards.dailyGoalJustCompleted).toBe(true);
  });

  it("earns +1 Life on 3+ triage reviews (capped at maxLives=2) without advancing streak", () => {
    let state = normalizeGameState({}, "2026-12-17");
    expect(state.lives).toBe(1);

    // Reviews 1 and 2 do not earn a life yet
    for (let i = 0; i < 2; i++) {
      const step = reduceGameState({
        rawState: state,
        appliedTodayCount: 0,
        dailyGoal: 3,
        todayKey: "2026-12-17",
        event: { type: "triage_reviewed", locked: true },
      });
      state = step.state;
      expect(step.rewards.livesEarned).toBe(0);
      expect(state.lives).toBe(1);
      expect(state.current_streak).toBe(0);
    }

    // 3rd review earns +1 Life (1 -> 2), streak still stays 0
    const third = reduceGameState({
      rawState: state,
      appliedTodayCount: 0,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "triage_reviewed", locked: true },
    });
    expect(third.rewards.livesEarned).toBe(1);
    expect(third.state.lives).toBe(2);
    expect(third.state.current_streak).toBe(0);
    expect(third.state.locked_count_today).toBe(3);

    // Extra reviews same day do not exceed maxLives or re-award
    const fourth = reduceGameState({
      rawState: third.state,
      appliedTodayCount: 0,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "triage_reviewed", locked: false },
    });
    expect(fourth.rewards.livesEarned).toBe(0);
    expect(fourth.state.lives).toBe(2);
  });

  it("consumes 1 Life per missed day if sufficient, or resets streak when gap exceeds Lives", () => {
    // 1 missed day (2026-12-16) with 1 Life -> streak survives, lives drops to 0
    const saved = reduceGameState({
      rawState: {
        current_streak: 5,
        longest_streak: 5,
        last_completed_date: "2026-12-15",
        lives: 1,
      },
      appliedTodayCount: 1,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "apply_submitted" },
    });
    expect(saved.rewards.livesConsumed).toBe(1);
    expect(saved.state.lives).toBe(0);
    expect(saved.state.current_streak).toBe(6);
    expect(saved.state.frozen_dates).toContain("2026-12-16");

    // 2 missed days with only 1 Life -> streak resets before today's apply starts Day 1
    const reset = reduceGameState({
      rawState: {
        current_streak: 5,
        longest_streak: 5,
        last_completed_date: "2026-12-14",
        lives: 1,
      },
      appliedTodayCount: 1,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "apply_submitted" },
    });
    expect(reset.rewards.livesConsumed).toBe(0);
    expect(reset.state.current_streak).toBe(1);
    expect(reset.state.longest_streak).toBe(5);
  });

  it("resets daily counters and lock_prompt_dismissed_date on the next local day", () => {
    const day1 = reduceGameState({
      rawState: {},
      appliedTodayCount: 0,
      dailyGoal: 3,
      todayKey: "2026-12-17",
      event: { type: "dismiss_lock_prompt" },
    });
    expect(day1.state.lock_prompt_dismissed_date).toBe("2026-12-17");

    const day2 = reduceGameState({
      rawState: day1.state,
      appliedTodayCount: 0,
      dailyGoal: 3,
      todayKey: "2026-12-18",
      event: { type: "sync" },
    });
    expect(day2.state.triage_count_today).toBe(0);
    expect(day2.state.locked_count_today).toBe(0);
    expect(day2.state.lock_prompt_dismissed_date).toBeNull();
    expect(day2.state.life_earned_date).toBeNull();
  });
});
