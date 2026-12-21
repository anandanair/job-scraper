import type { SupabaseClient } from "@supabase/supabase-js";

/** Skipped sightings are kept this long, then folded into search_stats_daily. */
export const SKIPPED_SIGHTING_DAYS = 90;

/**
 * Moves skipped sightings older than `days` into the permanent daily totals and deletes them.
 * Saved and known sightings are kept. Returns how many rows were rolled up, or null when the
 * database doesn't have the function yet (or the call failed). Never throws.
 */
export async function rollUpOldSightings(
  supabase: Pick<SupabaseClient, "rpc">,
  days = SKIPPED_SIGHTING_DAYS
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc("roll_up_old_sightings", { p_days: days });
    if (error) {
      console.warn(`[Sightings] Couldn't roll up old skipped jobs: ${error.message}`);
      return null;
    }
    const count = typeof data === "number" ? data : Number(data ?? 0);
    return Number.isFinite(count) ? count : 0;
  } catch (err) {
    console.warn(`[Sightings] Couldn't roll up old skipped jobs: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
