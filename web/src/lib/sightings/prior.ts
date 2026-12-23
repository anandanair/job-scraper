import type { SupabaseClient } from "@supabase/supabase-js";
import type { SightingStage } from "./codes";

export interface PriorSighting {
  listingId: string;
  source: string;
  query: string;
  stage: SightingStage;
  skipReason: string | null;
  settingsFp: string | null;
}

/** The unique key of a job_sightings row. */
export function sightingKey(listingId: string, source: string, query: string): string {
  return `${source}\u0000${listingId}\u0000${query}`;
}

const LOOKUP_CHUNK = 150;

/**
 * Earlier job_sightings rows for these listing IDs, keyed by sightingKey. Chunked `in()` lookups
 * keep each request small. On any error it returns what it has (an empty map at worst), so a run
 * just judges everything again.
 */
export async function loadPriorSightings(
  supabase: SupabaseClient,
  listingIds: string[]
): Promise<Map<string, PriorSighting>> {
  const out = new Map<string, PriorSighting>();
  const ids = [...new Set(listingIds.map((id) => String(id).trim()).filter(Boolean))];
  for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
    const { data, error } = await supabase
      .from("job_sightings")
      .select("listing_id, source, query, stage, skip_reason, settings_fp")
      .in("listing_id", ids.slice(i, i + LOOKUP_CHUNK));
    if (error) {
      console.warn("[Sightings] Could not read earlier sightings:", error.message);
      break;
    }
    for (const r of data || []) {
      const row: PriorSighting = {
        listingId: String(r.listing_id),
        source: String(r.source),
        query: String(r.query ?? ""),
        stage: r.stage as SightingStage,
        skipReason: (r.skip_reason as string | null) ?? null,
        settingsFp: (r.settings_fp as string | null) ?? null,
      };
      out.set(sightingKey(row.listingId, row.source, row.query), row);
    }
  }
  return out;
}
