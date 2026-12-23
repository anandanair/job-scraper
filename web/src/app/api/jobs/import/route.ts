import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { evaluateJobFit, formatResumeToText } from "@/lib/llm";
import { getCompanyIntelligence } from "@/lib/company-intel";
import { Resume } from "@/types";
import { UnsafeUrlError } from "@/lib/net/safe-fetch";
import { fetchJobFromUrl } from "@/lib/jobs/fetch-from-url";
import crypto from "crypto";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { url, title, company, location, description, workplace_type } = body;

    let posting;
    try {
      posting = await fetchJobFromUrl(url, { title, company, location, description, workplaceType: workplace_type });
    } catch (fetchErr) {
      if (fetchErr instanceof UnsafeUrlError) {
        return NextResponse.json({ error: `URL not allowed: ${fetchErr.message}` }, { status: 400 });
      }
      throw fetchErr;
    }
    const { title: finalTitle, company: finalCompany, location: finalLocation, description: finalDescription, provider } = posting;
    const extractedJobId = posting.jobId;
    let finalWorkplaceType = posting.workplaceType;

    if (!finalTitle || !finalDescription) {
      return NextResponse.json(
        { error: "Could not extract job title or description. Please provide them manually." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const jobId = extractedJobId || `imported_${crypto.randomBytes(6).toString("hex")}`;

    // Infer workplace type if not set
    if (!finalWorkplaceType) {
      const combined = `${finalTitle} ${finalLocation} ${finalDescription.slice(0, 1000)}`.toLowerCase();
      if (combined.includes("remote")) finalWorkplaceType = "remote";
      else if (combined.includes("hybrid")) finalWorkplaceType = "hybrid";
      else finalWorkplaceType = "onsite";
    }

    const newJobPayload = {
      job_id: jobId,
      company: finalCompany || "Unknown Company",
      job_title: finalTitle,
      level: "Not specified",
      location: finalLocation,
      description: finalDescription,
      provider,
      workplace_type: finalWorkplaceType,
      application_url: url ? url.trim() : null,
      status: "new",
      job_state: "new",
      is_active: true,
      scraped_at: new Date().toISOString(),
      last_checked: new Date().toISOString(),
    };

    const { data: insertedJob, error: insertError } = await supabase
      .from("jobs")
      .upsert(newJobPayload, { onConflict: "job_id" })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    let returnJob = insertedJob;

    // Trigger AI Scoring in background or immediately
    try {
      const { data: baseResumeData } = await supabase
        .from("base_resume")
        .select("resume_data")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (baseResumeData?.resume_data) {
        const { data: dbSettings } = await supabase
          .from("app_settings")
          .select("dream_job_profile, job_search_mode")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const searchMode = (dbSettings?.job_search_mode as any) || "get_hired_fast";

        // Fetch Stage 1 company intelligence only in Dream Hunter mode
        let companyIntel = null;
        if (searchMode === "dream_hunter" && finalCompany) {
          try {
            companyIntel = await getCompanyIntelligence(
              finalCompany,
              finalLocation !== "Not specified" ? finalLocation : "Singapore",
              supabase,
              false,
              {
                applicationUrl: url ? url.trim() : null,
                jobTitle: finalTitle,
              }
            );
          } catch (intelErr: any) {
            console.warn("[ImportJob] Could not fetch company intel:", intelErr.message);
          }
        }

        const resumeText = formatResumeToText(baseResumeData.resume_data as Resume);
        const evalResult = await evaluateJobFit(
          resumeText,
          {
            job_id: jobId,
            job_title: finalTitle,
            company: finalCompany,
            level: "Not specified",
            description: finalDescription,
          },
          dbSettings?.dream_job_profile,
          searchMode,
          companyIntel
        );

        if (evalResult) {
          const { data: updatedJob } = await supabase
            .from("jobs")
            .update({
              resume_score: evalResult.resume_score,
              dream_score: evalResult.dream_score,
              total_score: evalResult.total_score,
              score_breakdown: evalResult.score_breakdown,
              resume_score_stage: "initial",
            })
            .eq("job_id", jobId)
            .select()
            .single();

          if (updatedJob) {
            returnJob = updatedJob;
          }
        }
      }
    } catch (scoreErr) {
      console.warn("[ImportJob] Scoring failed after import:", scoreErr);
    }

    return NextResponse.json({ success: true, job: returnJob });
  } catch (err: any) {
    console.error("[ImportJob] Unexpected error:", err);
    return NextResponse.json({ error: err.message || "Failed to import job" }, { status: 500 });
  }
}
