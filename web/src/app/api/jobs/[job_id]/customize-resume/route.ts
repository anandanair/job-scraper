import { NextResponse } from "next/server";
import { revalidateTag, revalidatePath } from "next/cache";
import { tailorJob, TailorError } from "@/lib/tailoring/tailor-job";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import type { TailoringPreferences } from "@/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job_id: string }> },
) {
  try {
    const { job_id } = await params;
    if (!job_id) {
      return NextResponse.json(
        { error: "Job ID is required" },
        { status: 400 },
      );
    }

    let body: {
      target_length?: TailoringPreferences["target_length"];
      focus_tone?: TailoringPreferences["focus_tone"];
      custom_guidance?: string;
      regenerate?: boolean;
    } = {};
    try {
      const text = await request.text();
      if (text && text.trim()) {
        body = JSON.parse(text);
      }
    } catch {
      // Empty or non-JSON body falls back to defaults
    }

    const prefsOverride: Partial<TailoringPreferences> | undefined =
      body.target_length || body.focus_tone || typeof body.custom_guidance === "string"
        ? {
            ...(body.target_length ? { target_length: body.target_length } : {}),
            ...(body.focus_tone ? { focus_tone: body.focus_tone } : {}),
            ...(typeof body.custom_guidance === "string"
              ? { custom_guidance: body.custom_guidance }
              : {}),
          }
        : undefined;

    const result = await tailorJob(createSupabaseStaticClient(), job_id, { preferences: prefsOverride, regenerate: body.regenerate });
    if (!result) throw new TailorError("This job doesn't need a resume any more.", 409);
    const { job, resume, resumeId } = result;

    try {
      revalidateTag("dashboard-stats", "default");
      revalidatePath("/");
      revalidatePath(`/jobs/${job_id}`);
    } catch (e) {
      console.warn("Revalidate error:", e);
    }

    // The full scoring state, so screens never overwrite fields they did not get.
    return NextResponse.json({
      success: true,
      job_id,
      customized_resume_id: resumeId,
      resume_link: `/api/customized_resumes/${resumeId}/pdf`,
      resume_score: job.resume_score,
      resume_score_stage: job.resume_score_stage,
      dream_score: job.dream_score ?? null,
      total_score: job.total_score ?? null,
      score_breakdown: job.score_breakdown ?? null,
      customized_resume: resume,
    });
  } catch (error: any) {
    if (error instanceof TailorError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error customizing resume:", error);
    return NextResponse.json(
      { error: "Failed to customize resume", details: error.message },
      { status: 500 },
    );
  }
}
