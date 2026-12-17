import { NextResponse } from "next/server";
import {
  getAppSettings,
  getJobById,
  getUserProfileByEmail,
} from "@/lib/supabase/queries";
import { generateScreeningAnswerWithLLM } from "@/lib/llm";
import { cleanCompanyName } from "@/lib/company-intel";
import { sanitizeScreeningVault } from "@/lib/daily-sprint";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import type { CompanyProfile } from "@/types";

export const dynamic = "force-dynamic";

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
      question?: unknown;
      maxLength?: unknown;
      notes?: unknown;
      currentAnswer?: unknown;
      instruction?: unknown;
    } | null;
    const optionalText = (v: unknown, max: number) =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

    const question =
      typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) {
      return NextResponse.json(
        { error: "Screening question is required" },
        { status: 400 },
      );
    }

    const [job, baseResume, appSettings] = await Promise.all([
      getJobById(job_id),
      getUserProfileByEmail(),
      getAppSettings().catch(() => null),
    ]);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (!baseResume) {
      return NextResponse.json(
        {
          error:
            "No master resume found. Please configure your profile in Resume Studio first.",
        },
        { status: 400 },
      );
    }

    // Read cached company profile if present (never triggers slow live scraping)
    let companyIntel: CompanyProfile | null = null;
    if (job.company) {
      try {
        const supabase = createSupabaseStaticClient();
        const key = cleanCompanyName(job.company).toLowerCase();
        const { data } = await supabase
          .from("company_profiles")
          .select("*")
          .eq("company_name", key)
          .maybeSingle();
        if (data) {
          companyIntel = data as CompanyProfile;
        }
      } catch {
        // Non-fatal
      }
    }

    const maxLength =
      typeof body?.maxLength === "number" && body.maxLength > 0
        ? Math.min(4000, Math.round(body.maxLength))
        : undefined;

    const answer = await generateScreeningAnswerWithLLM(
      baseResume,
      {
        job_title: job.job_title,
        company: job.company,
        description: job.description,
        location: job.location,
      },
      question,
      {
        screeningVault: sanitizeScreeningVault(appSettings?.screening_vault),
        companyIntel,
        maxLength,
        notes: optionalText(body?.notes, 2500),
        currentAnswer: optionalText(body?.currentAnswer, 4000),
        instruction: optionalText(body?.instruction, 400),
      },
    );

    return NextResponse.json({ answer });
  } catch (err) {
    console.error("POST /api/jobs/[job_id]/screening-answer error:", err);
    return NextResponse.json(
      {
        error: "Failed to draft screening answer",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
