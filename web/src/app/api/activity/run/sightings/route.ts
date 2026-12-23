import { NextResponse } from "next/server";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { isSkipReason } from "@/lib/sightings/codes";
import { SIGHTING_ROW_COLUMNS, type SightingRow } from "@/lib/sightings/rows";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 20;

/**
 * Jobs one run skipped, for the run report's list and "Check this job".
 * GET /api/activity/run/sightings?run_id=<id>&source=<source>&reason=<code>&page=<n>
 * → { rows: (SightingRow & { saved: boolean })[], total, page, pageSize }
 */
export async function GET(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  }
  const params = new URL(req.url).searchParams;
  const runId = params.get("run_id") || "";
  const source = params.get("source") || "";
  const reason = params.get("reason") || "";
  const page = Math.max(0, Number.parseInt(params.get("page") || "0", 10) || 0);
  if (!UUID.test(runId)) return NextResponse.json({ error: "Pass a run id." }, { status: 400 });
  if (reason && !isSkipReason(reason)) return NextResponse.json({ error: "Unknown skip reason." }, { status: 400 });

  try {
    const supabase = createSupabaseStaticClient();
    let query = supabase
      .from("job_sightings")
      .select(SIGHTING_ROW_COLUMNS, { count: "exact" })
      .eq("run_id", runId)
      .eq("stage", "skipped");
    if (source) query = query.eq("source", source);
    if (reason) query = query.eq("skip_reason", reason);
    const { data, error, count } = await query
      .order("seen_at", { ascending: true })
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;

    const rows = (data ?? []) as unknown as SightingRow[];
    // Which were saved since (rescued by a check), so the list can link to them.
    const ids = [...new Set(rows.map((r) => r.listing_id))];
    const saved = new Set<string>();
    if (ids.length > 0) {
      const { data: jobs } = await supabase.from("jobs").select("job_id").in("job_id", ids);
      for (const j of jobs ?? []) saved.add(String(j.job_id));
    }
    return NextResponse.json({
      rows: rows.map((r) => ({ ...r, saved: saved.has(r.listing_id) })),
      total: count ?? rows.length,
      page,
      pageSize: PAGE_SIZE,
    });
  } catch (err) {
    console.error("Error reading skipped jobs:", err);
    const message = err instanceof Error ? err.message : "Could not read the skipped jobs.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
