import { NextResponse } from "next/server";
import {
  getLocalScheduleStatus,
  registerLocalSchedule,
  triggerPipelineBackground,
  unregisterLocalSchedule,
} from "@/lib/system/local-scheduler";
import { updateAppSettings } from "@/lib/supabase/queries";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const osStatus = getLocalScheduleStatus();
    let automationMode: string | null = null;
    let scheduleTimezone = "Asia/Singapore";
    let scheduleHour = 19;
    let scheduleMinute = 0;
    let lastScrapedAt: string | null = null;

    if (isSupabaseConfigured()) {
      try {
        const supabase = createSupabaseStaticClient();
        const { data } = await supabase
          .from("app_settings")
          .select(
            "automation_mode, schedule_timezone, schedule_hour, schedule_minute, last_scraped_at"
          )
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data) {
          automationMode = data.automation_mode ?? null;
          scheduleTimezone = data.schedule_timezone || scheduleTimezone;
          if (typeof data.schedule_hour === "number") scheduleHour = data.schedule_hour;
          if (typeof data.schedule_minute === "number") scheduleMinute = data.schedule_minute;
          lastScrapedAt = data.last_scraped_at || null;
        }
      } catch {
        // fail soft
      }
    }

    return NextResponse.json({
      ...osStatus,
      automationMode,
      scheduleTimezone,
      scheduleHour,
      scheduleMinute,
      lastScrapedAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to query local scheduler status." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: "enable" | "disable" | "run-now" | "set-mode";
      mode?: "local" | "github" | "manual";
    };

    const action = body.action;

    if (action === "enable") {
      const reg = registerLocalSchedule();
      if (!reg.success) {
        return NextResponse.json(
          { success: false, error: reg.error, status: reg.status },
          { status: 400 }
        );
      }
      if (isSupabaseConfigured()) {
        await updateAppSettings({ automation_mode: "local" }).catch(() => {});
      }
      return NextResponse.json({
        success: true,
        automationMode: "local",
        status: reg.status,
      });
    }

    if (action === "disable") {
      const unreg = unregisterLocalSchedule();
      const nextMode = body.mode === "github" ? "github" : "manual";
      if (isSupabaseConfigured()) {
        await updateAppSettings({ automation_mode: nextMode }).catch(() => {});
      }
      return NextResponse.json({
        success: true,
        automationMode: nextMode,
        status: unreg.status,
      });
    }

    if (action === "set-mode" && body.mode) {
      if (body.mode === "local") {
        const reg = registerLocalSchedule();
        if (!reg.success) {
          return NextResponse.json(
            { success: false, error: reg.error, status: reg.status },
            { status: 400 }
          );
        }
        if (isSupabaseConfigured()) {
          await updateAppSettings({ automation_mode: "local" }).catch(() => {});
        }
        return NextResponse.json({
          success: true,
          automationMode: "local",
          status: reg.status,
        });
      }

      const unreg = unregisterLocalSchedule();
      if (isSupabaseConfigured()) {
        await updateAppSettings({ automation_mode: body.mode }).catch(() => {});
      }
      return NextResponse.json({
        success: true,
        automationMode: body.mode,
        status: unreg.status,
      });
    }

    if (action === "run-now") {
      const run = triggerPipelineBackground(true);
      if (!run.started) {
        return NextResponse.json(
          { success: false, error: run.error || "Could not start local pipeline." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        pid: run.pid,
        message: "Started local pipeline (scrape -> score -> tailor -> manage) in background.",
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to update local schedule." },
      { status: 500 }
    );
  }
}
