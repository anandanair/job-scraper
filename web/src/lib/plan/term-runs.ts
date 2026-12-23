import type { SupabaseClient } from "@supabase/supabase-js";
import type { TermRuns } from "./rotation";

/** When each word last ran on a site, or null when that isn't known (not set up yet, or unreadable). */
export async function loadTermRuns(supabase: SupabaseClient, source: string): Promise<TermRuns | null> {
  try {
    const { data, error } = await supabase.from("search_term_runs").select("term, last_run_at").eq("source", source);
    if (error) return null;
    return new Map(
      ((data || []) as { term: string; last_run_at: string }[]).map((r) => [r.term, Date.parse(r.last_run_at)] as const)
    );
  } catch {
    return null;
  }
}

/** Notes that these words finished on a site. Never throws: at worst they run again sooner. */
export async function markTermsRun(
  supabase: SupabaseClient,
  source: string,
  terms: string[],
  at: Date = new Date()
): Promise<void> {
  const rows = [...new Set(terms.map((t) => t.trim().toLowerCase()).filter(Boolean))].map((term) => ({
    source,
    term,
    last_run_at: at.toISOString(),
  }));
  if (rows.length === 0) return;
  try {
    const { error } = await supabase.from("search_term_runs").upsert(rows, { onConflict: "source,term" });
    if (error) console.warn("[Plan] Could not note which searches ran:", error.message);
  } catch (err) {
    console.warn("[Plan] Could not note which searches ran:", (err as Error)?.message || err);
  }
}
