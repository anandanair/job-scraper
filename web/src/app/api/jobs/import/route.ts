import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import {
  buildScoreUpdate,
  evaluateScoreableJob,
  loadBaseResumeText,
  loadScoringSettings,
  probeScoringColumns,
} from "@/lib/scoring/score-one";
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
      const scoring = await loadScoringSettings(supabase);
      const evalResult = await evaluateScoreableJob(
        { ...scoring, supabase, baseResumeText: await loadBaseResumeText(supabase), companyIntelMemo: new Map() },
        {
          job_id: jobId,
          job_title: finalTitle,
          company: finalCompany,
          level: null,
          location: finalLocation !== "Not specified" ? finalLocation : null,
          description: finalDescription,
          application_url: url ? url.trim() : null,
        }
      );

      if (evalResult) {
        const { data: updatedJob } = await supabase
          .from("jobs")
          .update(buildScoreUpdate(evalResult, await probeScoringColumns(supabase)))
          .eq("job_id", jobId)
          .select()
          .single();

        if (updatedJob) {
          returnJob = updatedJob;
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
