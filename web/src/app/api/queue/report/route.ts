import { NextRequest, NextResponse } from "next/server";
import { getPlanState } from "@/lib/plan/store";
import { getDayReport, getReportList, REPORT_DAYS } from "@/lib/queue/report";
import { createSupabaseServerClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

const wholeNumber = (value: string | null, max: number) => Math.min(max, Math.max(0, parseInt(value ?? "0", 10) || 0));

/**
 * GET /api/queue/report?back=1                             one day: 0 is today
 * GET /api/queue/report?back=1&list=left_out&offset=20     its jobs that were left out, or still wait
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const back = wholeNumber(params.get("back"), REPORT_DAYS - 1);
  const list = params.get("list");
  try {
    const supabase = await createSupabaseServerClient();
    const { data: settings } = await supabase.from("app_settings").select("schedule_timezone").order("updated_at", { ascending: false }).limit(1).maybeSingle();
    const timezone = (settings?.schedule_timezone as string | null) ?? null;
    if (list === "left_out" || list === "waiting") {
      return NextResponse.json(await getReportList(supabase, { list, back, timezone, offset: wholeNumber(params.get("offset"), 100_000) }));
    }
    const state = await getPlanState(supabase);
    const kinds = state.status === "active" ? state.active.plan.directions.map(({ id, name }) => ({ id, name })) : [];
    return NextResponse.json({ report: await getDayReport(supabase, { back, timezone, kinds }), days: REPORT_DAYS });
  } catch (err) {
    console.error("[QueueReport] Failed:", err);
    return NextResponse.json({ error: "Couldn't load this day." }, { status: 500 });
  }
}
