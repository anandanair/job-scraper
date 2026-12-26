import { NextResponse } from "next/server";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { deriveFirstRunStatus, FirstRunJob, FirstRunRun } from "@/lib/setup/firstRun";
import { resolveDailyLimits } from "@/lib/daily-limits";

/** Newest jobs shown in the live feed. */
const FEED_SIZE = 20;

export const dynamic = "force-dynamic";

/**
 * Progress of the first run after setup (and the dashboard banner that follows it).
 * GET /api/setup/first-run?since=<ISO time the run was started>
 */
export async function GET(req: Request) {
  const sinceParam = new URL(req.url).searchParams.get("since");
  const sinceMs = sinceParam ? Date.parse(sinceParam) : NaN;
  if (!sinceParam || !Number.isFinite(sinceMs)) {
    return NextResponse.json({ error: "Missing or invalid 'since' time." }, { status: 400 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  }

  const since = new Date(sinceMs).toISOString();
  try {
    const supabase = createSupabaseStaticClient();
    const [runsRes, foundRes, scoredRes, maybeRes, settingsRes, jobsRes] = await Promise.all([
      supabase
        .from("automation_runs")
        .select("workflow_id, status, error_message, summary, errors_list, metrics, started_at")
        .gte("started_at", since)
        .order("started_at", { ascending: false })
        .limit(20),
      supabase.from("jobs").select("job_id", { count: "exact", head: true }).eq("job_state", "new").gte("scraped_at", since),
      supabase
        .from("jobs")
        .select("job_id", { count: "exact", head: true })
        .eq("job_state", "new")
        .gte("scraped_at", since)
        .not("resume_score", "is", null),
      supabase.from("jobs").select("job_id", { count: "exact", head: true }).eq("job_state", "maybe").gte("scraped_at", since),
      supabase
        .from("app_settings")
        .select("jobs_to_score_per_run, max_jobs_per_search")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("jobs")
        .select("job_id, job_title, company, provider, total_score")
        .eq("job_state", "new")
        .gte("scraped_at", since)
        .order("scraped_at", { ascending: false })
        .limit(FEED_SIZE),
    ]);

    if (runsRes.error) throw runsRes.error;

    const status = deriveFirstRunStatus({
      since,
      now: Date.now(),
      runs: (runsRes.data || []) as FirstRunRun[],
      found: foundRes.count ?? 0,
      scored: scoredRes.count ?? 0,
      maybe: maybeRes.count ?? 0,
      scoreLimit: resolveDailyLimits(settingsRes.data as Parameters<typeof resolveDailyLimits>[0]).jobs,
      jobs: (jobsRes.data || []) as FirstRunJob[],
    });

    return NextResponse.json({ success: true, status });
  } catch (err: any) {
    console.error("Error reading first-run progress:", err);
    return NextResponse.json({ error: err?.message || "Could not read progress." }, { status: 500 });
  }
}
