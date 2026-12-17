import { NextRequest, NextResponse } from "next/server";
import { JOB_LIST_TABS, fetchJobListFrom, parseJobListFilters, type JobListTab } from "@/lib/jobs-list";

export const dynamic = "force-dynamic";

/**
 * GET /api/jobs/list?tab=tailored|top-matches|new&offset=20&<filters>
 * Next batch for the Jobs page's endless scroll (same filters as the page URL).
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const tab = params.get("tab") as JobListTab;
    if (!JOB_LIST_TABS.includes(tab)) {
      return NextResponse.json({ error: "Unknown list" }, { status: 400 });
    }
    const offset = Math.max(0, parseInt(params.get("offset") || "0", 10) || 0);
    const { jobs, total } = await fetchJobListFrom(tab, offset, parseJobListFilters(params));
    return NextResponse.json({ jobs, total });
  } catch (err) {
    console.error("GET /api/jobs/list error:", err);
    return NextResponse.json(
      { error: "Failed to load jobs", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
