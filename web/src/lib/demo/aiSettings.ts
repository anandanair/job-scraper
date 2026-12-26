import { isDatabaseConfigured } from "@/lib/db/mode";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import { resolveDbProfile, runWithProfile } from "./profile";

/**
 * The demo workspace has no AI key of its own: AI actions in a demo use the user's real AI
 * settings. They are read from the real database for each call and merged in memory only;
 * nothing here writes them to the demo database (updateAppSettings drops these keys in demo
 * mode, and /api/settings refuses AI changes there).
 */
export const AI_SETTING_KEYS = [
  "llm_provider",
  "llm_model",
  "llm_api_key",
  "llm_base_url",
  "llm_tier",
  "llm_max_rpm",
  "llm_request_delay_seconds",
  "llm_daily_request_budget",
  "sorter_provider",
  "sorter_api_key",
] as const;

type AiSettingKey = (typeof AI_SETTING_KEYS)[number];
type Row = Record<string, unknown>;

/** The demo row with every AI setting taken from the real row (no real row: no key). */
export function withRealAiSettings<T extends object>(demo: T | null, real: Row | null): T | null {
  if (!demo) return demo;
  const merged: Row = { ...(demo as Row) };
  for (const key of AI_SETTING_KEYS) {
    if (real && real[key] !== undefined) merged[key] = real[key];
    else if (key === "llm_api_key" || key === "sorter_api_key") merged[key] = null;
  }
  return merged as T;
}

/** Removes AI settings from a write, so a demo never stores the user's key or provider. */
export function withoutAiSettings<T extends object>(payload: T): Omit<T, AiSettingKey> {
  const copy: Row = { ...(payload as Row) };
  for (const key of AI_SETTING_KEYS) delete copy[key];
  return copy as Omit<T, AiSettingKey>;
}

/** The user's real AI settings (null when they haven't set up a database yet). */
export async function readRealAiSettings(): Promise<Row | null> {
  if (!isDatabaseConfigured()) return null;
  return runWithProfile("real", async () => {
    try {
      const { data } = await createSupabaseStaticClient()
        .from("app_settings")
        .select("*") // naming the columns would fail on a database without the newest ones
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const row = data as Row | null;
      return row ? Object.fromEntries(AI_SETTING_KEYS.filter((key) => key in row).map((key) => [key, row[key]])) : null;
    } catch {
      return null;
    }
  });
}

/** In demo mode, swaps in the real AI settings; otherwise returns the settings unchanged. */
export async function overlayRealAiSettingsIfDemo<T extends object>(settings: T | null): Promise<T | null> {
  if ((await resolveDbProfile()) !== "demo") return settings;
  return withRealAiSettings(settings, await readRealAiSettings());
}
