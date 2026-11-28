import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { getJobById } from "@/lib/supabase/queries";
import { getDeepCompanyIntelligence } from "@/lib/company-intel";

export const dynamic = "force-dynamic";

async function handleIntelRequest(
  rawCompany: string,
  jobId?: string | null,
  force: boolean = false
) {
  const companyName = decodeURIComponent(rawCompany || "").trim();
  if (!companyName || companyName.length < 2) {
    return NextResponse.json({ error: "Company name is required" }, { status: 400 });
  }

  let location = "Singapore";
  let applicationUrl: string | null = null;
  let jobTitle: string | null = null;

  if (jobId) {
    try {
      const job = await getJobById(jobId);
      if (job) {
        location = job.location || location;
        applicationUrl = job.application_url || null;
        jobTitle = job.job_title || null;
      }
    } catch {
      // non-fatal
    }
  }

  const supabase = await createSupabaseServerClient();
  const profile = await getDeepCompanyIntelligence(
    companyName,
    location,
    supabase,
    force,
    { applicationUrl, jobTitle }
  );

  if (!profile) {
    return NextResponse.json(
      { error: "Could not resolve company intelligence" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, profile });
}

/**
 * GET /api/companies/[company]/intel?jobId=...&force=true
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ company: string }> }
) {
  try {
    const { company } = await params;
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId");
    const force = searchParams.get("force") === "true";
    return await handleIntelRequest(company, jobId, force);
  } catch (err: any) {
    console.error("[CompanyIntel API GET] Error:", err);
    return NextResponse.json(
      { error: "Failed to fetch company intelligence", details: err?.message || String(err) },
      { status: 500 }
    );
  }
}

/**
 * POST /api/companies/[company]/intel
 * Forces or triggers a Stage 2 deep research refresh.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ company: string }> }
) {
  try {
    const { company } = await params;
    const body = await request.json().catch(() => ({}));
    const jobId = typeof body?.jobId === "string" ? body.jobId : null;
    const force = Boolean(body?.force ?? true);
    return await handleIntelRequest(company, jobId, force);
  } catch (err: any) {
    console.error("[CompanyIntel API POST] Error:", err);
    return NextResponse.json(
      { error: "Failed to refresh company intelligence", details: err?.message || String(err) },
      { status: 500 }
    );
  }
}
