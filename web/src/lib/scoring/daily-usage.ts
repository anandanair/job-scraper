import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import { RESCUE_SCORE } from "@/lib/sightings/spot-check";

export interface ScoredToday {
  count: number;
  /** Why jobs scored today couldn't be counted (e.g. no scored_at column yet). */
  error: string | null;
}

/** Listings among these rows: a listing has one row per search that found it. */
const countListings = (rows: { source: unknown; listing_id: unknown }[]) =>
  new Set(rows.map((r) => `${r.source}\u0000${r.listing_id}`)).size;

/**
 * AI scores used today (schedule time zone): jobs scored, plus skipped jobs that were checked but
 * not saved. Checked jobs that were a good match are saved as jobs, so they're already counted.
 */
export async function scoredToday(supabase: SupabaseClient, timezone: string | null | undefined): Promise<ScoredToday> {
  const since = startOfTodayIso(timezone);
  const [jobs, checks] = await Promise.all([
    supabase.from("jobs").select("job_id", { count: "exact", head: true }).gte("scored_at", since),
    supabase.from("job_sightings").select("source, listing_id").gte("checked_at", since).lt("check_score", RESCUE_SCORE),
  ]);
  // No job_sightings table yet means nothing was checked.
  const checked = checks.error ? 0 : countListings(checks.data ?? []);
  return { count: (jobs.error ? 0 : jobs.count ?? 0) + checked, error: jobs.error?.message ?? null };
}

/** Spot checks done today, or null when they can't be read (e.g. the database update hasn't run). */
export async function spotChecksToday(supabase: SupabaseClient, timezone: string | null | undefined): Promise<number | null> {
  const { data, error } = await supabase
    .from("job_sightings")
    .select("source, listing_id")
    .eq("checked_by", "spot_check")
    .gte("checked_at", startOfTodayIso(timezone));
  return error ? null : countListings(data ?? []);
}
