import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppSettings, Resume } from "@/types";
import { planFromSettings } from "./from-settings";
import { draftPlan } from "./draft";
import { preparePlan } from "./prepare";
import { applyPlanChanges, proposePlanChanges, readPlanChanges, type PlanChange } from "./propose";
import { resumeFingerprint } from "./resume-fp";
import type { SuggestionLLM } from "@/lib/setup/searchSuggestions";
import {
  activatePlan,
  deleteDraft,
  getPlanState,
  getPlanVersion,
  listPlanVersions,
  saveDraft,
  type PlanState,
  type PlanVersion,
} from "./store";
import { emptyPlan, type PlanOrigin, type SearchPlan } from "./types";
import { planProblems } from "./validate";

/** A plan action that can't go ahead, with a message for the user and an HTTP status. */
export class PlanError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const CHANGED_ELSEWHERE = "Your plan was changed somewhere else. Reload the page to see it.";

/** The plan state, for actions that need the plan tables. Throws when they can't be used. */
async function usableState(supabase: SupabaseClient): Promise<Exclude<PlanState, { status: "update_pending" | "error" }>> {
  const state = await getPlanState(supabase);
  if (state.status === "update_pending") throw new PlanError("Your database needs an update first. Use the update banner at the top.", 409);
  if (state.status === "error") throw new PlanError(`Couldn't read your plan: ${state.message}`, 503);
  return state;
}

async function latestRow<T>(supabase: SupabaseClient, table: string, columns: string, orderBy: string): Promise<T | null> {
  const { data, error } = await supabase.from(table).select(columns).order(orderBy, { ascending: false }).limit(1).maybeSingle();
  if (error) throw new PlanError(`Couldn't read your saved data: ${error.message}`, 503);
  return data as T | null;
}

const readSettings = (supabase: SupabaseClient) =>
  latestRow<Partial<AppSettings>>(supabase, "app_settings", "*", "updated_at");

const readResume = async (supabase: SupabaseClient): Promise<Resume | null> =>
  (await latestRow<{ resume_data: Resume }>(supabase, "base_resume", "resume_data", "created_at"))?.resume_data ?? null;

/** Everything the plan screen shows. */
export interface PlanView {
  /** active: approved. review: waiting for approval. Otherwise the plan can't be shown yet. */
  status: "active" | "review" | "update_pending" | "error";
  plan: SearchPlan;
  /** Version the plan was read at; null before the first approval. */
  version: number | null;
  changes: PlanChange[];
  /** The resume's work history changed since the plan was approved. */
  resumeChanged: boolean;
  history: PlanVersion[];
  /** False when the plan was only worked out from the old settings just now. */
  saved: boolean;
}

/** For a page that has to open even though the plan couldn't be loaded. */
export const unavailablePlanView = (): PlanView => ({ status: "error", plan: emptyPlan(), version: null, changes: [], resumeChanged: false, history: [], saved: false });

export async function getPlanView(supabase: SupabaseClient): Promise<PlanView> {
  const state = await getPlanState(supabase);
  const empty = { plan: emptyPlan(), version: null, changes: [], resumeChanged: false, history: [], saved: false };
  if (state.status === "update_pending" || state.status === "error") return { ...empty, status: state.status };
  if (state.status === "draft") return { ...empty, status: "review", plan: state.draft.plan, saved: true };
  if (state.status === "none") return { ...empty, status: "review", plan: preparePlan(planFromSettings(await readSettings(supabase))) };
  const { active, draft } = state;
  const [resume, history] = await Promise.all([readResume(supabase), listPlanVersions(supabase)]);
  return {
    status: "active",
    plan: active.plan,
    version: active.version,
    changes: readPlanChanges(draft?.changes, active.plan),
    resumeChanged: Boolean(active.resumeFp && resume && resumeFingerprint(resume) !== active.resumeFp),
    history,
    saved: true,
  };
}

/**
 * What opening the app needs: "ready" with an approved plan, "review" when one waits for the
 * user (a first draft is made from the old settings, without AI), or "unknown" while the
 * database needs an update or can't be read, which never counts as having no plan.
 */
export async function preparePlanGate(supabase: SupabaseClient): Promise<"ready" | "review" | "unknown"> {
  const state = await getPlanState(supabase);
  if (state.status === "active") return "ready";
  if (state.status === "update_pending" || state.status === "error") return "unknown";
  if (state.status === "none") {
    await saveDraft(supabase, { plan: preparePlan(planFromSettings(await readSettings(supabase))), origin: "upgrade" });
  }
  return "review";
}

/** Approves a first plan, or saves the user's own edits as a new version. */
export async function approvePlan(
  supabase: SupabaseClient,
  input: { plan: unknown; version: number | null; origin?: PlanOrigin }
): Promise<{ plan: SearchPlan; version: number }> {
  const state = await usableState(supabase);
  const active = state.status === "active" ? state.active : null;
  if ((active?.version ?? null) !== input.version) throw new PlanError(CHANGED_ELSEWHERE, 409);
  const plan = preparePlan(input.plan);
  const [problem] = planProblems(plan);
  if (problem) throw new PlanError(problem, 400);

  // Activating clears the draft row, so proposals the user hasn't looked at yet are put back.
  const proposed = state.status === "active" ? readPlanChanges(state.draft?.changes, plan) : [];
  const origin = input.origin ?? (state.status === "active" ? "edit" : state.status === "draft" ? state.draft.origin : "upgrade");
  const resumeFp = active ? active.resumeFp : resumeFingerprint(await readResume(supabase));
  const version = await activatePlan(supabase, plan, origin, resumeFp);
  if (proposed.length) await saveDraft(supabase, { plan, origin: "proposal", changes: proposed });
  return { plan, version };
}

/** Keeps edits made while reviewing a first plan. */
export async function savePlanDraft(supabase: SupabaseClient, raw: unknown): Promise<SearchPlan> {
  const state = await usableState(supabase);
  if (state.status === "active") throw new PlanError(CHANGED_ELSEWHERE, 409);
  const plan = preparePlan(raw);
  await saveDraft(supabase, { plan, origin: state.status === "draft" ? state.draft.origin : "setup" });
  return plan;
}

/** Drafts a plan from the user's words and resume. Saved only while no plan is approved. */
export async function draftPlanFor(
  supabase: SupabaseClient,
  input: { words: string; plan?: unknown; setup?: boolean },
  llm: SuggestionLLM
): Promise<{ plan: SearchPlan; source: "ai" | "rules" }> {
  const state = await usableState(supabase);
  const saved = state.status === "active" ? state.active.plan : state.status === "draft" ? state.draft.plan : null;
  const current = input.plan ? preparePlan(input.plan) : saved ?? planFromSettings(await readSettings(supabase));
  const result = await draftPlan({ words: input.words, resume: await readResume(supabase), current }, llm);
  if (state.status !== "active") {
    const origin = state.status === "draft" ? state.draft.origin : input.setup ? "setup" : "upgrade";
    await saveDraft(supabase, { plan: result.plan, origin });
  }
  return result;
}

/** Asks the AI for changes to the approved plan and keeps them until the user decides. */
export async function proposeFor(supabase: SupabaseClient, request: string, llm: SuggestionLLM): Promise<PlanChange[]> {
  const state = await usableState(supabase);
  if (state.status !== "active") throw new PlanError("Approve your plan first.", 409);
  const resume = await readResume(supabase);
  let changes: PlanChange[];
  try {
    changes = await proposePlanChanges({ plan: state.active.plan, resume, request }, llm);
  } catch (err) {
    console.warn("[Plan] Could not suggest changes:", (err as Error)?.message);
    throw new PlanError("The AI couldn't suggest changes right now. Try again in a minute.", 502);
  }
  if (changes.length) await saveDraft(supabase, { plan: state.active.plan, origin: "proposal", changes });
  // Nothing to change: the plan still fits this resume, so stop pointing it out.
  else if (!request.trim()) await noteResumeSeen(supabase, resume);
  return changes;
}

async function noteResumeSeen(supabase: SupabaseClient, resume: Resume | null): Promise<void> {
  const { error } = await supabase.from("search_plans").update({ resume_fp: resumeFingerprint(resume) }).eq("status", "active");
  if (error) throw new PlanError(`Couldn't update your plan: ${error.message}`, 500);
}

/** Applies the accepted changes to the plan as it is now and drops the rest. */
export async function resolveChanges(
  supabase: SupabaseClient,
  accepted: string[]
): Promise<{ plan: SearchPlan; version: number }> {
  const state = await usableState(supabase);
  if (state.status !== "active") throw new PlanError("Approve your plan first.", 409);
  const { active, draft } = state;
  const changes = readPlanChanges(draft?.changes, active.plan);
  const resume = await readResume(supabase);
  if (!changes.some((c) => accepted.includes(c.id))) {
    // The user turned everything down (or it no longer applies): keep the plan as it is.
    if (accepted.length) throw new PlanError("These changes no longer fit your plan. Reload the page to see it.", 409);
    await deleteDraft(supabase);
    await noteResumeSeen(supabase, resume);
    return { plan: active.plan, version: active.version };
  }
  const plan = preparePlan(applyPlanChanges(active.plan, changes, accepted));
  const [problem] = planProblems(plan);
  if (problem) throw new PlanError(problem, 400);
  return { plan, version: await activatePlan(supabase, plan, "proposal", resumeFingerprint(resume)) };
}

/** Brings back an earlier version, as a new one, so nothing is lost. */
export async function restoreVersion(supabase: SupabaseClient, version: number): Promise<{ plan: SearchPlan; version: number }> {
  const state = await usableState(supabase);
  if (state.status !== "active") throw new PlanError("Approve your plan first.", 409);
  const old = await getPlanVersion(supabase, version);
  if (!old) throw new PlanError("That version is no longer saved.", 404);
  return { plan: old.plan, version: await activatePlan(supabase, old.plan, "undo", state.active.resumeFp) };
}
