import type { SupabaseClient } from "@supabase/supabase-js";
import { getZonedParts, normalizeTimezone } from "@/lib/schedule-utils";
import { cooldownKey } from "@/lib/scraper/cooldowns";

/**
 * How many LinkedIn job pages may be opened in a day. Kept with LinkedIn's pause, one per
 * environment. A day LinkedIn pushed back halves the next one; every clean day adds some again.
 */

export const LINKEDIN_POSTS_PER_DAY = 40;
const FEWEST = 10;
const STEP_UP = 10;

const TABLE = "scraper_cooldowns";

export interface LimitState {
  read_limit: number | null;
  /** The last day LinkedIn was used, e.g. "2026-12-27". */
  limit_day: string | null;
  pushed_back: boolean;
}

/** The date in the user's time zone, e.g. "2026-12-27". */
export function localDay(timezone: string | null | undefined, now: Date = new Date()): string {
  const { year, month, day } = getZonedParts(now, normalizeTimezone(timezone || "UTC"));
  return [year, month, day].map((n) => String(n).padStart(2, "0")).join("-");
}

/** Pure rule for the first visit of a new day. */
export function limitForNewDay({ read_limit, pushed_back }: LimitState): number {
  const last = read_limit ?? LINKEDIN_POSTS_PER_DAY;
  return pushed_back ? Math.max(FEWEST, Math.floor(last / 2)) : Math.min(LINKEDIN_POSTS_PER_DAY, last + STEP_UP);
}

/** Today's limit. Call it only when LinkedIn is used: a day without LinkedIn isn't a clean day. */
export async function linkedInLimitFor(supabase: SupabaseClient, day: string): Promise<number> {
  const key = cooldownKey("linkedin");
  const { data, error } = await supabase.from(TABLE).select("read_limit, limit_day, pushed_back").eq("key", key).maybeSingle();
  if (error) throw new Error(`Couldn't read LinkedIn's daily limit (${error.message}).`);
  const state = (data as LimitState | null) ?? { read_limit: null, limit_day: null, pushed_back: false };
  if (state.limit_day === day) return state.read_limit ?? LINKEDIN_POSTS_PER_DAY;

  const limit = limitForNewDay(state);
  const saved = await supabase.from(TABLE).upsert({ key, read_limit: limit, limit_day: day, pushed_back: false }, { onConflict: "key" });
  if (saved.error) throw new Error(`Couldn't save LinkedIn's daily limit (${saved.error.message}).`);
  return limit;
}

/** Whether LinkedIn told us to slow down or blocked us on this day. */
export async function linkedInPushedBackOn(supabase: SupabaseClient, day: string): Promise<boolean> {
  const { data, error } = await supabase.from(TABLE).select("limit_day, pushed_back").eq("key", cooldownKey("linkedin")).maybeSingle();
  if (error) throw new Error(`Couldn't read LinkedIn's daily limit (${error.message}).`);
  return data?.limit_day === day && data.pushed_back === true;
}

/** LinkedIn told us to slow down or blocked us today. */
export async function noteLinkedInPushBack(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.from(TABLE).upsert({ key: cooldownKey("linkedin"), pushed_back: true }, { onConflict: "key" });
  if (error) throw new Error(`Couldn't note that LinkedIn pushed back (${error.message}).`);
}
