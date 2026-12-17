import { NextResponse } from "next/server";
import { getAppliedTrackerJobs, updateAppSettings } from "@/lib/supabase/queries";
import {
  clampDailyApplyGoal,
  sanitizeScreeningVault,
} from "@/lib/daily-sprint";
import { applyHabitEvent } from "@/lib/gamification/store";
import { countApplications } from "@/lib/applied-status";

export const dynamic = "force-dynamic";

type HabitActionBody =
  | { action: "set_goal"; dailyApplyGoal: number }
  | { action: "save_vault"; screeningVault: unknown }
  | { action: "record_apply" }
  | { action: "record_triage"; count?: number; locked?: boolean }
  | { action: "dismiss_lock_prompt" };

/**
 * Habit snapshot for the navbar "today" widget: daily goal progress, streak and
 * search mode. Saves the synced state when it changed (for example the streak
 * advanced because a job was marked applied outside Home), so the next day's
 * reconciliation sees it.
 */
export async function GET() {
  try {
    const [habit, tracker] = await Promise.all([
      applyHabitEvent({ type: "sync" }),
      getAppliedTrackerJobs().catch(() => ({ jobs: [] })),
    ]);

    return NextResponse.json({
      dailyApplyGoal: habit.dailyApplyGoal,
      appliedTodayCount: habit.appliedToday.count,
      habitState: habit.state,
      jobSearchMode: habit.settings?.job_search_mode ?? "get_hired_fast",
      needsActionCount: countApplications(tracker.jobs).needsAction,
    });
  } catch (err) {
    console.error("GET /api/home/habit error:", err);
    return NextResponse.json(
      {
        error: "Failed to load habit progress",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as HabitActionBody | null;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json({ error: "Invalid habit action payload" }, { status: 400 });
    }

    if (body.action === "save_vault") {
      const screeningVault = sanitizeScreeningVault(body.screeningVault);
      await updateAppSettings({ screening_vault: screeningVault });
      return NextResponse.json({ screeningVault });
    }

    if (body.action === "set_goal") {
      const dailyApplyGoal = clampDailyApplyGoal(body.dailyApplyGoal);
      const habit = await applyHabitEvent(
        { type: "goal_updated", dailyGoal: dailyApplyGoal },
        { dailyGoal: dailyApplyGoal, extraSettings: { daily_apply_goal: dailyApplyGoal } },
      );

      return NextResponse.json({
        dailyApplyGoal,
        habitState: habit.state,
        rewards: habit.rewards,
        appliedTodayCount: habit.appliedToday.count,
        appliedTodayJobs: habit.appliedToday.jobs,
      });
    }

    if (body.action === "record_apply") {
      const habit = await applyHabitEvent({ type: "apply_submitted" });

      return NextResponse.json({
        dailyApplyGoal: habit.dailyApplyGoal,
        appliedTodayCount: habit.appliedToday.count,
        appliedTodayJobs: habit.appliedToday.jobs,
        habitState: habit.state,
        rewards: habit.rewards,
      });
    }

    if (body.action === "record_triage") {
      const habit = await applyHabitEvent({
        type: "triage_reviewed",
        count: typeof body.count === "number" ? body.count : 1,
        locked: Boolean(body.locked),
      });

      return NextResponse.json({
        dailyApplyGoal: habit.dailyApplyGoal,
        appliedTodayCount: habit.appliedToday.count,
        habitState: habit.state,
        rewards: habit.rewards,
      });
    }

    if (body.action === "dismiss_lock_prompt") {
      const habit = await applyHabitEvent({ type: "dismiss_lock_prompt" });
      return NextResponse.json({ habitState: habit.state, rewards: habit.rewards });
    }

    return NextResponse.json({ error: "Unsupported habit action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/home/habit error:", err);
    return NextResponse.json(
      {
        error: "Failed to update habit progress",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
