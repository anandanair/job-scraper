import { NextResponse } from "next/server";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { readRunFunnelScores } from "@/lib/activity/searchFunnel";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Scored and good-match counts per source for one scrape run (get_run_funnel), joined from the
 * jobs it found. Scoring runs separately, so these grow after the scrape finishes.
 * GET /api/activity/run/funnel?id=<run id> → { sources: RunFunnelScores[] }
 */
export async function GET(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  }
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Pass a run id." }, { status: 400 });

  try {
    const supabase = createSupabaseStaticClient();
    const { data, error } = await supabase.rpc("get_run_funnel", { p_run_id: id });
    if (error) throw error;
    return NextResponse.json({ sources: readRunFunnelScores(data) });
  } catch (err) {
    console.error("Error reading run funnel:", err);
    // Older databases without the migration: no scores yet rather than an error screen.
    return NextResponse.json({ sources: [] });
  }
}
