import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { readSearchPerformance, type SearchPerformance } from "./performance";

/** Search results for the Analytics card. Null when the database can't answer (e.g. not migrated yet). */
export async function getSearchPerformance(days = 30): Promise<SearchPerformance | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data, error } = await createSupabaseStaticClient().rpc("get_search_performance", { p_days: days });
    if (error) throw error;
    return readSearchPerformance(data, days);
  } catch (err) {
    console.warn("Could not read search performance:", err instanceof Error ? err.message : err);
    return null;
  }
}
