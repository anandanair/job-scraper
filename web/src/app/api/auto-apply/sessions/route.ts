import { NextRequest, NextResponse } from "next/server";
import {
  checkDuplicateApplication,
  countTodayLinkedInEasyApplies,
  createApplicationSession,
  getAppSettings,
  getCoverLetterByJobIdStatic,
  getJobByIdStatic,
  getLatestSessionForJob,
  getUserProfileByEmail,
} from "@/lib/supabase/queries";
import { resolveApplicationDestinationOnDemand } from "@/lib/auto-apply/url-resolver";
import { resolveJobListingUrl } from "@/lib/jobs/url";
import {
  isServerlessCloudRuntime,
  spawnApplyWorker,
} from "@/lib/auto-apply/worker-manager";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("job_id") || "";
    if (!jobId) {
      return NextResponse.json({ error: "job_id is required" }, { status: 400 });
    }

    const [job, session, settings, linkedInTodayCount] = await Promise.all([
      getJobByIdStatic(jobId),
      getLatestSessionForJob(jobId),
      getAppSettings(),
      countTodayLinkedInEasyApplies(),
    ]);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const duplicateCheck = await checkDuplicateApplication({
      jobId: job.job_id,
      company: job.company,
      jobTitle: job.job_title,
      canonicalApplyUrl: session?.target_apply_url || job.application_url,
    });

    const dailyWarnLimit =
      settings?.application_profile?.linkedin_easy_apply_daily_warn_limit ?? 10;

    return NextResponse.json({
      session,
      duplicateCheck,
      linkedInTodayCount,
      dailyWarnLimit,
      hasApplyUrl: Boolean(resolveJobListingUrl(job)),
      isServerless: isServerlessCloudRuntime(),
    });
  } catch (err: any) {
    console.error("GET /api/auto-apply/sessions error:", err);
    return NextResponse.json(
      { error: "Failed to check Auto Apply session", details: err.message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    if (isServerlessCloudRuntime()) {
      return NextResponse.json(
        {
          error:
            "Auto Apply browser automation requires running JobTrack locally (start.bat / start.sh) so it can connect to your desktop Chromium browser.",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const jobId = String(body.job_id || "").trim();
    if (!jobId) {
      return NextResponse.json({ error: "job_id is required" }, { status: 400 });
    }

    const [job, baseResume, coverLetter] = await Promise.all([
      getJobByIdStatic(jobId),
      getUserProfileByEmail(),
      getCoverLetterByJobIdStatic(jobId),
    ]);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (job.is_interested === false) {
      return NextResponse.json(
        { error: "Cannot Auto Apply to a job marked as Not Interested." },
        { status: 400 }
      );
    }
    if (!baseResume) {
      return NextResponse.json(
        { error: "No master resume found. Please configure your resume in Resume Studio first." },
        { status: 400 }
      );
    }

    // 1. Ensure job has an actionable application URL before spawning anything
    const listingUrl = resolveJobListingUrl(job);
    if (!listingUrl) {
      return NextResponse.json(
        {
          error:
            "Auto Apply is disabled because this job does not have an application URL.",
        },
        { status: 400 }
      );
    }

    // 2. On-demand external ATS URL resolution
    const resolution = await resolveApplicationDestinationOnDemand(job);
    if (!resolution.targetUrl) {
      return NextResponse.json(
        {
          error:
            resolution.unsupportedReason ||
            "Auto Apply is disabled because this job does not have an application URL.",
        },
        { status: 400 }
      );
    }

    // 3. Duplicate prevention gate
    const dupCheck = await checkDuplicateApplication({
      jobId: job.job_id,
      company: job.company,
      jobTitle: job.job_title,
      canonicalApplyUrl: resolution.canonicalUrl,
    });

    if (dupCheck.isDuplicate) {
      return NextResponse.json(
        {
          error: dupCheck.reason || "Duplicate or already-applied job detected.",
          existingSessionId: dupCheck.existingSessionId || null,
        },
        { status: 409 }
      );
    }

    const selectedResumeId =
      body.customized_resume_id !== undefined
        ? body.customized_resume_id
        : job.customized_resume_id || null;

    const selectedCoverLetterId =
      body.include_cover_letter === false
        ? null
        : body.cover_letter_id || coverLetter?.id || null;

    const session = await createApplicationSession({
      job_id: job.job_id,
      customized_resume_id: selectedResumeId,
      cover_letter_id: selectedCoverLetterId,
      ats_provider: resolution.atsProvider,
      target_apply_url: resolution.targetUrl,
      state: resolution.atsProvider === "unsupported_singpass" ? "waiting_for_user_input" : "preparing",
      blocker_type: resolution.atsProvider === "unsupported_singpass" ? "unsupported_portal" : null,
      blocker_message: resolution.unsupportedReason || null,
    });

    if (resolution.atsProvider !== "unsupported_singpass") {
      spawnApplyWorker(session.id);
    }

    return NextResponse.json({ session }, { status: 201 });
  } catch (err: any) {
    console.error("POST /api/auto-apply/sessions error:", err);
    return NextResponse.json(
      { error: "Failed to start Auto Apply session", details: err.message },
      { status: 500 }
    );
  }
}
