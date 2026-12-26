import { NextResponse } from "next/server";
import { resolveDbProfile } from "@/lib/demo/profile";
import { resumeStage } from "@/lib/tailoring/soon";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

/** How the resume of a job marked as interested is coming along, and the resume once it is there. */
export async function GET(_req: Request, { params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  if ((await resolveDbProfile()) === "demo") return NextResponse.json({ stage: null, resume: null });
  // Before the database: a resume finished in between is then found by the next question, not missed.
  const stage = resumeStage(job_id);
  const { data, error } = await createSupabaseStaticClient()
    .from("jobs")
    .select("customized_resume_id, resume_score, resume_score_stage, dream_score, total_score, score_breakdown")
    .eq("job_id", job_id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Couldn't check the resume." }, { status: 500 });
  const id = data?.customized_resume_id;
  return NextResponse.json({ stage, resume: id ? { ...data, resume_link: `/api/customized_resumes/${id}/pdf` } : null });
}
