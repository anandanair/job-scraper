import { NextResponse } from "next/server";
import { getJobById, getUserProfileByEmail } from "@/lib/supabase/queries";
import {
  rewriteResumeItemWithLLM,
  type InlineRewriteAction,
  type InlineRewriteTarget,
} from "@/lib/llm";
import type { CurationPlan } from "@/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job_id: string }> },
) {
  try {
    const { job_id } = await params;
    if (!job_id) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      targetType?: InlineRewriteTarget;
      action?: InlineRewriteAction;
      customPrompt?: string;
      currentText?: string;
      currentBullets?: string[];
      curationPlan?: CurationPlan | null;
    } | null;

    if (!body?.targetType || !body?.action) {
      return NextResponse.json(
        { error: "targetType and action are required" },
        { status: 400 },
      );
    }

    const [job, baseResume] = await Promise.all([
      getJobById(job_id),
      getUserProfileByEmail(),
    ]);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (!baseResume) {
      return NextResponse.json(
        { error: "Master resume profile not found." },
        { status: 400 },
      );
    }

    const result = await rewriteResumeItemWithLLM({
      targetType: body.targetType,
      action: body.action,
      customPrompt: body.customPrompt,
      currentText: body.currentText,
      currentBullets: body.currentBullets,
      baseResume,
      jobDetails: {
        job_title: job.job_title,
        company: job.company,
        description: job.description || "",
      },
      curationPlan: body.curationPlan,
    });

    return NextResponse.json({ success: true, ...result }, { status: 200 });
  } catch (error: any) {
    console.error("Error in tailor-assist:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to rewrite item" },
      { status: 500 },
    );
  }
}
