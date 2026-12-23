import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { loadScraperSettings } from "@/lib/scraper/supabase-utils";
import { entryFromRow, SIGHTING_ROW_COLUMNS, type SightingRow } from "@/lib/sightings/rows";
import { prepareChecks } from "@/lib/sightings/spot-check-run";
import { RESCUE_SCORE, runSpotCheck } from "@/lib/sightings/spot-check";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * "Check this job": reads a skipped job, scores it against the resume, and saves it when it's a
 * good match (rescued_by = 'manual_check'). The score is stored on the sighting either way.
 * POST /api/sightings/<sighting id>/check → { score, rescued, jobId }
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  }
  const { id } = await params;
  const supabase = createSupabaseStaticClient();

  const { data, error } = await supabase.from("job_sightings").select(SIGHTING_ROW_COLUMNS).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "This skipped job is no longer on record." }, { status: 404 });
  const entry = entryFromRow(data as unknown as SightingRow);

  let deps;
  try {
    const settings = await loadScraperSettings(supabase);
    deps = await prepareChecks(supabase, "manual_check", { linkedinConfig: settings.linkedinConfig, quick: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Can't score jobs yet: ${message}` }, { status: 400 });
  }

  const result = await runSpotCheck([entry], deps);
  if (result.unreadable > 0) {
    return NextResponse.json({ error: "We couldn't read this job's page. It may have closed." }, { status: 422 });
  }
  if (result.checked === 0) {
    return NextResponse.json({ error: "The AI couldn't score this job. Try again later." }, { status: 502 });
  }

  const score = result.scores[0]?.score ?? 0;
  const rescued = result.rescued > 0;
  if (rescued) {
    try {
      revalidateTag("dashboard-stats", "default");
      revalidatePath("/");
      revalidatePath("/jobs/new");
      revalidatePath("/jobs/top-matches");
    } catch (e) {
      console.warn("Failed to revalidate after a rescue:", e);
    }
  }
  return NextResponse.json({
    score,
    rescued,
    good: score >= RESCUE_SCORE,
    jobId: rescued ? entry.listingId : null,
  });
}
