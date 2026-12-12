import { NextResponse } from "next/server";
import { revalidateTag, revalidatePath } from "next/cache";
import {
  getJobById,
  updateJobById,
  getUserProfileByEmail,
  getActiveResumeStyle,
  getAppSettings,
} from "@/lib/supabase/queries";
import { computeTotalScore } from "@/lib/scoring";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import {
  customizeResumeWithLLM,
  formatResumeToText,
  scoreJobWithResume,
} from "@/lib/llm";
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

    // 1. Fetch job
    const job = await getJobById(job_id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    // Exclude job if marked as Not Interested
    if (job.is_interested === false) {
      return NextResponse.json(
        {
          error:
            "Cannot customize resume: this job is marked as Not Interested (is_interested is FALSE).",
        },
        { status: 400 },
      );
    }

    // 2. Fetch baseline master profile
    const baseResume = await getUserProfileByEmail();
    if (!baseResume) {
      return NextResponse.json(
        {
          error:
            "No base resume profile found. Please upload/create one in Resume Studio.",
        },
        { status: 400 },
      );
    }

    // 3. Tailor resume content using Multi-Stage Agentic Pipeline (Strategist + Copywriter + Healer)
    console.log(
      `[API /customize-resume] ${body.regenerate ? "Regenerating" : "Tailoring"} resume for job ${job_id} ("${job.job_title}")...`,
    );
    const customizedData = await customizeResumeWithLLM(
      baseResume,
      {
        job_title: job.job_title,
        company: job.company,
        level: job.level,
        description: job.description,
      },
      prefsOverride,
    );

    // 4. Fetch active saved resume style for theme snapshotting
    const activeStyle = await getActiveResumeStyle();
    const supabase = createSupabaseStaticClient();

    // 5. Save Customized Resume into Supabase table (update in-place on regenerate if existing)
    let customizedResumeId =
      body.regenerate && job.customized_resume_id
        ? job.customized_resume_id
        : crypto.randomUUID();
    let resumeStreamingUrl = `/api/customized_resumes/${customizedResumeId}/pdf`;
    let savedRecord: any = null;

    if (body.regenerate && job.customized_resume_id) {
      const { data: updatedRow, error: updateError } = await supabase
        .from("customized_resumes")
        .update({
          ...customizedData,
          resume_link: resumeStreamingUrl,
        })
        .eq("id", customizedResumeId)
        .select("*")
        .maybeSingle();

      if (updateError) {
        console.error("Customized resume update error:", updateError);
        return NextResponse.json(
          {
            error: "Failed to regenerate customized resume",
            details: updateError.message,
          },
          { status: 500 },
        );
      }

      if (updatedRow) {
        savedRecord = updatedRow;
      } else {
        // Fallback if linked row was deleted
        customizedResumeId = crypto.randomUUID();
        resumeStreamingUrl = `/api/customized_resumes/${customizedResumeId}/pdf`;
      }
    }

    if (!savedRecord) {
      const dataToInsert = {
        id: customizedResumeId,
        ...customizedData,
        resume_link: resumeStreamingUrl,
        theme_config: activeStyle,
      };

      const { data: insertedRow, error: insertError } = await supabase
        .from("customized_resumes")
        .insert(dataToInsert)
        .select("*")
        .single();

      if (insertError) {
        console.error("Customized resume insert error:", insertError);
        return NextResponse.json(
          {
            error: "Failed to save customized resume to database",
            details: insertError?.message,
          },
          { status: 500 },
        );
      }
      savedRecord = insertedRow;
    }

    // 6. Stage 3: Re-score the job with the newly customized resume immediately (The Evaluator)
    console.log(
      `[API /customize-resume] Stage 3: Evaluating customized resume against job ${job_id}...`,
    );
    let newScore: number | null = null;
    try {
      const resumeText = formatResumeToText(customizedData);
      newScore = await scoreJobWithResume(resumeText, {
        job_id: job.job_id,
        job_title: job.job_title,
        company: job.company,
        level: job.level,
        description: job.description,
      });
      console.log(
        `[API /customize-resume] Custom resume rescore for ${job_id}: ${newScore}/100`,
      );
    } catch (evalErr: any) {
      console.warn(
        `[API /customize-resume] Notice: Rescoring with customized resume failed, keeping prior score:`,
        evalErr.message,
      );
    }

    // 7. Update Job Record with custom resume ID and new score
    const jobUpdates: Record<string, any> = {
      customized_resume_id: customizedResumeId,
    };
    if (newScore !== null) {
      jobUpdates.resume_score = newScore;
      jobUpdates.resume_score_stage = "custom";
      // Keep the composite in sync so Top Matches ordering reflects the new ATS score.
      const settingsForScore = await getAppSettings().catch(() => null);
      const isDreamMode = settingsForScore?.job_search_mode === "dream_hunter";
      jobUpdates.total_score = computeTotalScore(newScore, isDreamMode ? job.dream_score : null);
    }

    await updateJobById(job_id, jobUpdates);

    // 8. Revalidate tags and paths
    try {
      revalidateTag("dashboard-stats", "default");
      revalidatePath("/");
      revalidatePath(`/jobs/${job_id}`);
    } catch (e) {
      console.warn("Revalidate error:", e);
    }

    return NextResponse.json(
      {
        success: true,
        job_id,
        customized_resume_id: customizedResumeId,
        resume_link: resumeStreamingUrl,
        resume_score: newScore ?? job.resume_score,
        resume_score_stage:
          newScore !== null ? "custom" : job.resume_score_stage,
        // Return the full scoring state so clients never overwrite fields they did not get.
        // Tailoring re-scores ATS fit only: the dream score and company intel are unchanged.
        dream_score: job.dream_score ?? null,
        total_score: jobUpdates.total_score ?? job.total_score ?? null,
        score_breakdown: job.score_breakdown ?? null,
        customized_resume: savedRecord,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Error customizing resume:", error);
    return NextResponse.json(
      { error: "Failed to customize resume", details: error.message },
      { status: 500 },
    );
  }
}
