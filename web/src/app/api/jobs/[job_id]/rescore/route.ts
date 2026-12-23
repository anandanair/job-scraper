import { NextResponse } from "next/server";
import { revalidateTag, revalidatePath } from "next/cache";
import {
  getJobById,
  updateJobById,
  getCustomizedResumeById,
  getUserProfileByEmail,
} from "@/lib/supabase/queries";
import { formatResumeToText } from "@/lib/llm";
import { evaluateScoreableJob, loadScoringSettings } from "@/lib/scoring/score-one";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job_id: string }> }
) {
  try {
    const { job_id } = await params;
    if (!job_id) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    const job = await getJobById(job_id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    let resumeData: any = null;
    let stage: "custom" | "initial" = "initial";

    try {
      const text = await request.text();
      if (text && text.trim()) {
        const parsedBody = JSON.parse(text);
        if (parsedBody?.resumeData && typeof parsedBody.resumeData === "object") {
          resumeData = parsedBody.resumeData;
          stage = job.customized_resume_id ? "custom" : "initial";
        }
      }
    } catch {
      // Empty body falls back to stored resume lookup
    }

    // 1. Try to get customized resume if available
    if (!resumeData && job.customized_resume_id) {
      resumeData = await getCustomizedResumeById(job.customized_resume_id);
      if (resumeData) {
        stage = "custom";
      }
    }

    // 2. If no custom resume, fall back to base resume
    if (!resumeData) {
      resumeData = await getUserProfileByEmail();
      stage = "initial";
    }

    if (!resumeData) {
      return NextResponse.json(
        { error: "No resume found to score against. Upload a base resume first." },
        { status: 400 }
      );
    }

    const supabase = createSupabaseStaticClient();
    const companyIntelMemo = new Map();
    const evalResult = await evaluateScoreableJob(
      {
        ...(await loadScoringSettings(supabase)),
        supabase,
        baseResumeText: formatResumeToText(resumeData),
        // Someone asked for this score by hand, so look the company up again too.
        refreshCompanyIntel: true,
        companyIntelMemo,
      },
      job
    );

    if (!evalResult) {
      return NextResponse.json(
        { error: "AI failed to evaluate a score for this job" },
        { status: 502 }
      );
    }

    // Update job in Supabase
    await updateJobById(job_id, {
      resume_score: evalResult.resume_score,
      dream_score: evalResult.dream_score,
      total_score: evalResult.total_score,
      score_breakdown: evalResult.score_breakdown,
      resume_score_stage: stage,
    });

    // Invalidate dashboard stats & job pages cache
    try {
      revalidateTag("dashboard-stats", "default");
      revalidatePath("/");
      revalidatePath(`/jobs/${job_id}`);
      revalidatePath("/jobs/top-matches");
      revalidatePath("/jobs/new");
    } catch (e) {
      console.warn("Revalidate error:", e);
    }

    return NextResponse.json(
      {
        success: true,
        job_id,
        resume_score: evalResult.resume_score,
        dream_score: evalResult.dream_score,
        total_score: evalResult.total_score,
        score_breakdown: evalResult.score_breakdown,
        company_intel: [...companyIntelMemo.values()][0] ?? null,
        resume_score_stage: stage,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error rescoring job:", error);
    return NextResponse.json(
      { error: "Failed to rescore job", details: error.message },
      { status: 500 }
    );
  }
}
