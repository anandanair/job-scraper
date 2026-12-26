import { readAll } from "@/lib/queue/store";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { searchPerformance, type PerformanceRow, type SearchPerformance } from "./performance";

/** Search results for the Analytics card. Null when the database can't answer (e.g. not migrated yet). */
export async function getSearchPerformance(days = 30): Promise<SearchPerformance | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createSupabaseStaticClient();
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = await readAll<PerformanceRow>(
      (from, to) => supabase.from("job_queue").select("source, search_words, status").gte("found_at", since).order("id").range(from, to),
      "read how the searches did"
    );
    return searchPerformance(rows, days);
  } catch (err) {
    console.warn("Could not read search performance:", err instanceof Error ? err.message : err);
    return null;
  }
}
