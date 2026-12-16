import { NextResponse } from "next/server";
import {
  getAppSettings,
  getAppliedTodaySummary,
  getAppliedTrackerJobs,
  updateAppSettings,
} from "@/lib/supabase/queries";
import {
  clampDailyApplyGoal,
  sanitizeScreeningVault,
} from "@/lib/daily-sprint";
import { reduceGameState } from "@/lib/gamification";
import { countApplications } from "@/lib/applied-status";

export const dynamic = "force-dynamic";

type HabitActionBody =
  | { action: "set_goal"; dailyApplyGoal: number }
  | { action: "save_vault"; screeningVault: unknown }
  | { action: "record_apply" }
  | { action: "record_triage"; count?: number; locked?: boolean }
  | { action: "dismiss_lock_prompt" };

/**
 * Read-only habit snapshot for the navbar "today" widget: daily goal progress,
 * streak and search mode. Computes the synced state without saving it.
 */
export async function GET() {
  try {
    const settings = await getAppSettings();
    const [appliedToday, tracker] = await Promise.all([
      getAppliedTodaySummary(settings?.schedule_timezone),
      getAppliedTrackerJobs().catch(() => ({ jobs: [] })),
    ]);
    const dailyApplyGoal = clampDailyApplyGoal(settings?.daily_apply_goal);
    const { state: habitState } = reduceGameState({
      rawState: settings?.habit_state,
      appliedTodayCount: appliedToday.count,
      dailyGoal: dailyApplyGoal,
      todayKey: appliedToday.todayKey,
      event: { type: "sync" },
    });

    return NextResponse.json({
      dailyApplyGoal,
      appliedTodayCount: appliedToday.count,
      habitState,
      jobSearchMode: settings?.job_search_mode ?? "get_hired_fast",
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

    const settings = await getAppSettings();
    const timezone = settings?.schedule_timezone;

    if (body.action === "save_vault") {
      const screeningVault = sanitizeScreeningVault(body.screeningVault);
      await updateAppSettings({ screening_vault: screeningVault });
      return NextResponse.json({ screeningVault });
    }

    const appliedToday = await getAppliedTodaySummary(timezone);

    if (body.action === "set_goal") {
      const dailyApplyGoal = clampDailyApplyGoal(body.dailyApplyGoal);
      const { state: habitState, rewards } = reduceGameState({
        rawState: settings?.habit_state,
        appliedTodayCount: appliedToday.count,
        dailyGoal: dailyApplyGoal,
        todayKey: appliedToday.todayKey,
        event: { type: "goal_updated", dailyGoal: dailyApplyGoal },
      });

      await updateAppSettings({
        daily_apply_goal: dailyApplyGoal,
        habit_state: habitState,
      });

      return NextResponse.json({
        dailyApplyGoal,
        habitState,
        rewards,
        appliedTodayCount: appliedToday.count,
        appliedTodayJobs: appliedToday.jobs,
      });
    }

    const dailyApplyGoal = clampDailyApplyGoal(settings?.daily_apply_goal);

    if (body.action === "record_apply") {
      const { state: habitState, rewards } = reduceGameState({
        rawState: settings?.habit_state,
        appliedTodayCount: appliedToday.count,
        dailyGoal: dailyApplyGoal,
        todayKey: appliedToday.todayKey,
        event: { type: "apply_submitted" },
      });

      await updateAppSettings({ habit_state: habitState });

      return NextResponse.json({
        dailyApplyGoal,
        appliedTodayCount: appliedToday.count,
        appliedTodayJobs: appliedToday.jobs,
        habitState,
        rewards,
      });
    }

    if (body.action === "record_triage") {
      const { state: habitState, rewards } = reduceGameState({
        rawState: settings?.habit_state,
        appliedTodayCount: appliedToday.count,
        dailyGoal: dailyApplyGoal,
        todayKey: appliedToday.todayKey,
        event: {
          type: "triage_reviewed",
          count: typeof body.count === "number" ? body.count : 1,
          locked: Boolean(body.locked),
        },
      });

      await updateAppSettings({ habit_state: habitState });

      return NextResponse.json({
        dailyApplyGoal,
        appliedTodayCount: appliedToday.count,
        habitState,
        rewards,
      });
    }

    if (body.action === "dismiss_lock_prompt") {
      const { state: habitState, rewards } = reduceGameState({
        rawState: settings?.habit_state,
        appliedTodayCount: appliedToday.count,
        dailyGoal: dailyApplyGoal,
        todayKey: appliedToday.todayKey,
        event: { type: "dismiss_lock_prompt" },
      });

      await updateAppSettings({ habit_state: habitState });

      return NextResponse.json({ habitState, rewards });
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
