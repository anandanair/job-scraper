/**
 * Remembers when a site (LinkedIn) pushed back, so later runs wait instead of making it worse.
 *
 * Stored in `scraper_cooldowns`, one row per site and environment (`linkedin:local`,
 * `linkedin:github`): GitHub's shared servers get blocked far more often than a home
 * connection, and a block there shouldn't pause the user's own computer.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkedInBlockState } from "./linkedin-transport";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * First pause after a run spent its whole waiting budget on "slow down" answers (429 or
 * repeated empty answers); doubles per repeat.
 */
export const THROTTLE_BASE_MS = 30 * MINUTE;
export const THROTTLE_MAX_MS = 4 * HOUR;
/** First pause after a hard block (999 / 403 / sign-in wall); doubles per repeat. */
export const BLOCK_BASE_MS = 2 * HOUR;
export const BLOCK_MAX_MS = 12 * HOUR;

export type CooldownSource = "linkedin";
export type CooldownEnvironment = "local" | "github";

export interface CooldownRow {
  key: string;
  cooldown_until: string | null;
  last_state: string | null;
  last_status: number | null;
  strikes: number;
  updated_at?: string;
}

export interface ActiveCooldown {
  until: Date;
  state: LinkedInBlockState;
  strikes: number;
}

export function currentEnvironment(
  env: { GITHUB_ACTIONS?: string } = { GITHUB_ACTIONS: process.env.GITHUB_ACTIONS }
): CooldownEnvironment {
  return env.GITHUB_ACTIONS === "true" ? "github" : "local";
}

export function cooldownKey(source: CooldownSource, environment: CooldownEnvironment = currentEnvironment()): string {
  return `${source}:${environment}`;
}

/** How long to pause, given the block type and how many blocks in a row (1 = first). */
export function cooldownDurationMs(state: LinkedInBlockState, strikes: number, retryAfterMs: number | null = null): number {
  const n = Math.max(1, strikes);
  const factor = 2 ** (n - 1);
  if (state === "throttled" || state === "soft_empty") {
    return Math.min(THROTTLE_MAX_MS, Math.max(retryAfterMs ?? 0, THROTTLE_BASE_MS * factor));
  }
  return Math.min(BLOCK_MAX_MS, BLOCK_BASE_MS * factor);
}

// Used when there's no database client (dry runs, tests): pauses last for this process only.
const memory = new Map<string, CooldownRow>();

const TABLE = "scraper_cooldowns";

async function readRow(supabase: SupabaseClient | null | undefined, key: string): Promise<CooldownRow | null> {
  if (!supabase) return memory.get(key) ?? null;
  try {
    const { data, error } = await supabase.from(TABLE).select("*").eq("key", key).maybeSingle();
    if (error) {
      console.log(`[Cooldown] Could not read ${key} (${error.message}); assuming no pause.`);
      return null;
    }
    return (data as CooldownRow | null) ?? null;
  } catch (err: any) {
    console.log(`[Cooldown] Could not read ${key} (${err?.message || err}); assuming no pause.`);
    return null;
  }
}

async function writeRow(supabase: SupabaseClient | null | undefined, row: CooldownRow): Promise<void> {
  if (!supabase) {
    memory.set(row.key, row);
    return;
  }
  try {
    const { error } = await supabase.from(TABLE).upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) console.log(`[Cooldown] Could not save ${row.key} (${error.message}).`);
  } catch (err: any) {
    console.log(`[Cooldown] Could not save ${row.key} (${err?.message || err}).`);
  }
}

/** The pause still in force for this site here, or null. */
export async function getCooldown(
  supabase: SupabaseClient | null | undefined,
  source: CooldownSource,
  now: number = Date.now()
): Promise<ActiveCooldown | null> {
  const row = await readRow(supabase, cooldownKey(source));
  if (!row?.cooldown_until) return null;
  const until = new Date(row.cooldown_until);
  if (Number.isNaN(until.getTime()) || until.getTime() <= now) return null;
  return { until, state: (row.last_state as LinkedInBlockState) || "throttled", strikes: row.strikes ?? 1 };
}

/** Starts (or lengthens) a pause after a block. Returns when it ends. */
export async function recordBlock(
  supabase: SupabaseClient | null | undefined,
  source: CooldownSource,
  state: LinkedInBlockState,
  status: number | null,
  retryAfterMs: number | null,
  now: number = Date.now()
): Promise<Date> {
  const key = cooldownKey(source);
  const prev = await readRow(supabase, key);
  const strikes = (prev?.strikes ?? 0) + 1;
  const until = new Date(now + cooldownDurationMs(state, strikes, retryAfterMs));
  await writeRow(supabase, { key, cooldown_until: until.toISOString(), last_state: state, last_status: status, strikes });
  console.log(`[Cooldown] ${key} paused until ${until.toISOString()} (${state}, strike ${strikes}).`);
  return until;
}

/** A run finished with no block: the next block starts from the shortest pause again. */
export async function recordClean(supabase: SupabaseClient | null | undefined, source: CooldownSource): Promise<void> {
  const key = cooldownKey(source);
  const prev = await readRow(supabase, key);
  if (!prev || !prev.strikes) return;
  await writeRow(supabase, { ...prev, strikes: 0 });
}

/** Test hook. */
export function clearMemoryCooldowns(): void {
  memory.clear();
}
