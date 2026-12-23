import { NextResponse } from "next/server";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { getJobSearch } from "@/lib/system/job-search";
import { ActivityRunInput, buildActivity, STALE_RUNNING_MS } from "@/lib/activity/activity";

export const dynamic = "force-dynamic";

/**
 * What Shortlisted is doing in the background right now (or just finished), in plain words.
 * GET /api/activity → { activity, searching } (searching: a job search that can be stopped is running)
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ activity: buildActivity([], Date.now()) });
  }
  try {
    const supabase = createSupabaseStaticClient();
    const since = new Date(Date.now() - STALE_RUNNING_MS).toISOString();
    const { data, error } = await supabase
      .from("automation_runs")
      .select("id, workflow_id, status, started_at, completed_at, summary, error_message, errors_list, metrics")
      .gte("started_at", since)
      .order("started_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    return NextResponse.json({ activity: buildActivity((data || []) as ActivityRunInput[], Date.now()), searching: getJobSearch() !== null });
  } catch (err) {
    console.error("Error reading activity:", err);
    const message = err instanceof Error ? err.message : "Could not read activity.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
