import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanOrigin, SearchPlan } from "./types";
import { sanitizePlan } from "./validate";

export interface ActivePlan {
  version: number;
  plan: SearchPlan;
  origin: PlanOrigin;
  resumeFp: string | null;
  approvedAt: string | null;
}

export interface PlanDraft {
  id: string;
  plan: SearchPlan;
  origin: PlanOrigin;
  /** Proposed edits as stored; read them with readPlanChanges. */
  changes: unknown;
  resumeFp: string | null;
}

/**
 * Where the user's plan stands. "update_pending" (the table isn't there yet) and "error" (the
 * database couldn't be read) are not the same as having no plan: nothing may ask the user to
 * make a new one because of them.
 */
export type PlanState =
  | { status: "active"; active: ActivePlan; draft: PlanDraft | null }
  | { status: "draft"; draft: PlanDraft }
  | { status: "none" }
  | { status: "update_pending" }
  | { status: "error"; message: string };

interface PlanRow {
  id: string;
  version: number | null;
  status: string;
  origin: PlanOrigin;
  plan: unknown;
  changes: unknown;
  resume_fp: string | null;
  approved_at: string | null;
}

const COLUMNS = "id, version, status, origin, plan, changes, resume_fp, approved_at";

export const isMissingTable = (error: { code?: string } | null | undefined): boolean =>
  error?.code === "PGRST205" || error?.code === "42P01";

const toActive = (row: PlanRow): ActivePlan => ({
  version: row.version ?? 0,
  plan: sanitizePlan(row.plan),
  origin: row.origin,
  resumeFp: row.resume_fp,
  approvedAt: row.approved_at,
});

const toDraft = (row: PlanRow): PlanDraft => ({
  id: row.id,
  plan: sanitizePlan(row.plan),
  origin: row.origin,
  changes: row.changes,
  resumeFp: row.resume_fp,
});

export async function getPlanState(supabase: SupabaseClient): Promise<PlanState> {
  try {
    const { data, error } = await supabase.from("search_plans").select(COLUMNS).in("status", ["active", "draft"]);
    if (error) return isMissingTable(error) ? { status: "update_pending" } : { status: "error", message: error.message };
    const rows = (data || []) as unknown as PlanRow[];
    const active = rows.find((r) => r.status === "active");
    const draftRow = rows.find((r) => r.status === "draft");
    const draft = draftRow ? toDraft(draftRow) : null;
    if (active) return { status: "active", active: toActive(active), draft };
    return draft ? { status: "draft", draft } : { status: "none" };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

/** Makes this plan the active one (a new version) and clears any draft. Returns the version. */
export async function activatePlan(
  supabase: SupabaseClient,
  plan: SearchPlan,
  origin: PlanOrigin,
  resumeFp: string | null = null
): Promise<number> {
  const { data, error } = await supabase.rpc("activate_search_plan", {
    p_plan: plan,
    p_origin: origin,
    p_resume_fp: resumeFp,
  });
  if (error) throw new Error(`Could not save the plan: ${error.message}`);
  return Number(data);
}

/** Saves the one draft, replacing an earlier one. */
export async function saveDraft(
  supabase: SupabaseClient,
  draft: { plan: SearchPlan; origin: PlanOrigin; changes?: unknown[]; resumeFp?: string | null }
): Promise<void> {
  const row = {
    plan: draft.plan,
    origin: draft.origin,
    changes: draft.changes ?? [],
    resume_fp: draft.resumeFp ?? null,
  };
  const { data, error } = await supabase.from("search_plans").update(row).eq("status", "draft").select("id");
  if (error) throw new Error(`Could not save the draft: ${error.message}`);
  if (data && data.length > 0) return;
  const { error: insertError } = await supabase.from("search_plans").insert({ ...row, status: "draft" });
  if (insertError) throw new Error(`Could not save the draft: ${insertError.message}`);
}

export async function deleteDraft(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.from("search_plans").delete().eq("status", "draft");
  if (error) throw new Error(`Could not remove the draft: ${error.message}`);
}

export interface PlanVersion {
  version: number;
  origin: PlanOrigin;
  approvedAt: string | null;
  active: boolean;
}

/** Approved versions, newest first. */
export async function listPlanVersions(supabase: SupabaseClient, limit = 30): Promise<PlanVersion[]> {
  const { data, error } = await supabase
    .from("search_plans")
    .select("version, status, origin, approved_at")
    .neq("status", "draft")
    .order("version", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not read the plan history: ${error.message}`);
  return ((data || []) as unknown as PlanRow[]).map((r) => ({
    version: r.version ?? 0,
    origin: r.origin,
    approvedAt: r.approved_at,
    active: r.status === "active",
  }));
}

export async function getPlanVersion(supabase: SupabaseClient, version: number): Promise<ActivePlan | null> {
  const { data, error } = await supabase
    .from("search_plans")
    .select(COLUMNS)
    .eq("version", version)
    .maybeSingle();
  if (error) throw new Error(`Could not read that version: ${error.message}`);
  return data ? toActive(data as unknown as PlanRow) : null;
}
