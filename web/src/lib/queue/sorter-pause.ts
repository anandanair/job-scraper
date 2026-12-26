import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sorter } from "@/lib/sorter";

/** Remembers that the sorter's daily limit is used up, so the visits until then don't ask in vain. */

const TABLE = "scraper_cooldowns";
/** When the AI doesn't say when its limit starts again. */
const UNKNOWN_MS = 6 * 3_600_000;

const keyFor = (id: Sorter["id"]) => `sorter:${id}`;

export async function pauseSorter(supabase: SupabaseClient, id: Sorter["id"], until: Date | null, now: Date): Promise<void> {
  const cooldown_until = (until ?? new Date(now.getTime() + UNKNOWN_MS)).toISOString();
  const { error } = await supabase.from(TABLE).upsert({ key: keyFor(id), cooldown_until, last_state: "daily_limit" }, { onConflict: "key" });
  if (error) console.warn("[Queue] Couldn't note the AI's daily limit:", error.message);
}

export async function getSorterPause(supabase: SupabaseClient, id: Sorter["id"], now: Date): Promise<Date | null> {
  const { data } = await supabase.from(TABLE).select("cooldown_until").eq("key", keyFor(id)).maybeSingle();
  const until = data?.cooldown_until ? new Date(data.cooldown_until as string) : null;
  return until && until > now ? until : null;
}
