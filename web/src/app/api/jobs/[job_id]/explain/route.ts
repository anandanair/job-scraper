import { NextResponse } from "next/server";
import { explainJob, ExplainError } from "@/lib/scoring/explain";
import { friendlyAiError } from "@/lib/scoring/ai-error";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

/** The main AI explains a job's score. Written once, then read from the job. */
export async function POST(_request: Request, { params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  try {
    return NextResponse.json({ score_breakdown: await explainJob(createSupabaseStaticClient(), job_id) });
  } catch (error) {
    if (error instanceof ExplainError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[ExplainJob] Failed:", error);
    return NextResponse.json({ error: friendlyAiError(error) }, { status: 502 });
  }
}
