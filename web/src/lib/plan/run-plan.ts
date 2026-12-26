import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppSettings } from "@/types";
import { planFromSettings } from "./from-settings";
import { getPlanState } from "./store";
import type { SearchPlan } from "./types";

export interface RunPlan {
  plan: SearchPlan;
  /** Null when the plan was made from the old settings because none is approved yet. */
  version: number | null;
}

/**
 * The plan to search and score with: the approved one, or the old settings turned into a plan.
 * Whether a run may go ahead without approval is up to gate.ts. Throws when the plan can't be
 * read, so nothing runs on the wrong preferences.
 */
export async function loadRunPlan(
  supabase: SupabaseClient,
  settings: Partial<AppSettings> | null | undefined
): Promise<RunPlan> {
  const state = await getPlanState(supabase);
  if (state.status === "error") throw new Error(`Could not read your search plan: ${state.message}`);
  if (state.status === "active") return { plan: state.active.plan, version: state.active.version };
  return { plan: planFromSettings(settings), version: null };
}
