import { NextResponse } from "next/server";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { buildRunReport, RunReportInput } from "@/lib/activity/runReport";

export const dynamic = "force-dynamic";

/** A run started up to this long before `since` still counts as the one asked for. */
const SINCE_SLACK_MS = 15_000;

/**
 * One run and its plain-language report.
 * GET /api/activity/run?id=<run id>
 * GET /api/activity/run?workflow_id=<id>&since=<ISO> → the first run of that task started since then
 * (for "Watch live" right after starting a task, before its id is known).
 * → { run, report } or { run: null } while it hasn't started yet.
 */
export async function GET(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  }
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  const workflowId = params.get("workflow_id");
  const sinceMs = Date.parse(params.get("since") || "");

  if (!id && !(workflowId && Number.isFinite(sinceMs))) {
    return NextResponse.json({ error: "Pass id, or workflow_id and since." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseStaticClient();
    let query = supabase.from("automation_runs").select("*");
    query = id
      ? query.eq("id", id)
      : query
          .eq("workflow_id", workflowId!)
          .gte("started_at", new Date(sinceMs - SINCE_SLACK_MS).toISOString())
          .order("started_at", { ascending: true });
    const { data, error } = await query.limit(1).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ run: null, report: null });
    return NextResponse.json({ run: data, report: buildRunReport(data as RunReportInput, Date.now()) });
  } catch (err) {
    console.error("Error reading run:", err);
    const message = err instanceof Error ? err.message : "Could not read this run.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
