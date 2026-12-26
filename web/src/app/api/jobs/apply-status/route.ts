import { NextRequest, NextResponse } from "next/server";
import { resumeStage } from "@/lib/tailoring/soon";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

const MAX_IDS = 20;

/**
 * GET /api/jobs/apply-status?id=..&id=.. — where a few jobs stand, for the phone's "Continue" list
 * and for picking up a resume that finished while the phone was away.
 */
export async function GET(request: NextRequest) {
  const ids = request.nextUrl.searchParams.getAll("id").filter(Boolean).slice(0, MAX_IDS);
  if (ids.length === 0) return NextResponse.json({ jobs: [] });

  // Before the database, so a resume finished in between isn't missed.
  const stages = new Map(ids.map((id) => [id, resumeStage(id)]));
  const { data, error } = await createSupabaseStaticClient()
    .from("jobs")
    .select("job_id, status, is_interested, is_active, customized_resume_id")
    .in("job_id", ids);
  if (error) {
    console.error("GET /api/jobs/apply-status error:", error);
    return NextResponse.json({ error: "Couldn't check your jobs" }, { status: 500 });
  }
  return NextResponse.json({ jobs: (data ?? []).map((job) => ({ ...job, resume_stage: stages.get(job.job_id) ?? null })) });
}
