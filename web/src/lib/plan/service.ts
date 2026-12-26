import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppSettings, Resume } from "@/types";
import { planFromSettings } from "./from-settings";
import { resumeLanguages, withResumeLanguages } from "./languages";
import { closeInterview, getOpenInterview } from "./interview/store";
import type { Interview } from "./interview/types";
import { preparePlan } from "./prepare";
import { resumeFingerprint } from "./resume-fp";
import {
  activatePlan,
  getPlanState,
  getPlanVersion,
  isMissingTable,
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

export const CHANGED_ELSEWHERE = "Your plan was changed somewhere else. Reload the page to see it.";

/** The plan state, for actions that need the plan tables. Throws when they can't be used. */
export async function usableState(supabase: SupabaseClient): Promise<Exclude<PlanState, { status: "update_pending" | "error" }>> {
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

export const readSettings = (supabase: SupabaseClient) =>
  latestRow<Partial<AppSettings>>(supabase, "app_settings", "*", "updated_at");

export const readResume = async (supabase: SupabaseClient): Promise<Resume | null> =>
  (await latestRow<{ resume_data: Resume }>(supabase, "base_resume", "resume_data", "created_at"))?.resume_data ?? null;

/** A first plan from the settings people had before there were plans. */
async function planFromBefore(supabase: SupabaseClient): Promise<SearchPlan> {
  const [settings, resume] = await Promise.all([readSettings(supabase), readResume(supabase)]);
  return preparePlan(withResumeLanguages(planFromSettings(settings), resume));
}

/** Everything the plan screen shows. */
export interface PlanView {
  /** active: approved. review: waiting for approval. Otherwise the plan can't be shown yet. */
  status: "active" | "review" | "update_pending" | "error";
  plan: SearchPlan;
  /** Where a plan in review came from; null once one is approved. */
  origin: PlanOrigin | null;
  /** Version the plan was read at; null before the first approval. */
  version: number | null;
  /** A whole changed plan next to the approved one, for the user to apply or discard. */
  proposal: SearchPlan | null;
  /** An interview that isn't finished. */
  interview: Interview | null;
  /** The resume's work history changed since the plan was approved. */
  resumeChanged: boolean;
  history: PlanVersion[];
  /** Languages the resume lists, to start from when the plan has none. */
  resumeLanguages: string[];
  /** False when the plan was only worked out from the old settings just now. */
  saved: boolean;
}

const emptyView = { origin: null, version: null, proposal: null, interview: null, resumeChanged: false, resumeLanguages: [], history: [], saved: false };

/** For a page that has to open even though the plan couldn't be loaded. */
export const unavailablePlanView = (): PlanView => ({ ...emptyView, status: "error", plan: emptyPlan() });

export async function getPlanView(supabase: SupabaseClient): Promise<PlanView> {
  const state = await getPlanState(supabase);
  if (state.status === "update_pending" || state.status === "error") return { ...emptyView, plan: emptyPlan(), status: state.status };
  let interview: Interview | null;
  try {
    interview = await getOpenInterview(supabase);
  } catch (err) {
    // The interview's table comes with its own database update.
    return { ...emptyView, plan: emptyPlan(), status: isMissingTable(err as { code?: string }) ? "update_pending" : "error" };
  }
  if (state.status === "draft") {
    const languages = resumeLanguages(await readResume(supabase));
    return { ...emptyView, status: "review", plan: state.draft.plan, origin: state.draft.origin, interview, resumeLanguages: languages, saved: true };
  }
  if (state.status === "none") {
    const plan = await planFromBefore(supabase);
    return { ...emptyView, status: "review", plan, origin: "upgrade", interview, resumeLanguages: plan.languages };
  }
  const { active, draft } = state;
  const [resume, history] = await Promise.all([readResume(supabase), listPlanVersions(supabase)]);
  return {
    status: "active",
    plan: active.plan,
    origin: null,
    version: active.version,
    proposal: draft?.plan ?? null,
    interview,
    resumeLanguages: resumeLanguages(resume),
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
    await saveDraft(supabase, { plan: await planFromBefore(supabase), origin: "upgrade" });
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
  if (state.status === "active" && state.draft) throw new PlanError("Decide on the suggested plan first.", 409);

  const origin = input.origin ?? (state.status === "active" ? "edit" : state.status === "draft" ? state.draft.origin : "upgrade");
  const resumeFp = active ? active.resumeFp : resumeFingerprint(await readResume(supabase));
  const version = await activatePlan(supabase, plan, origin, resumeFp);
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

/** The plan was looked at with this resume, so stop pointing out that it changed. */
export async function noteResumeSeen(supabase: SupabaseClient, resume: Resume | null): Promise<void> {
  const { error } = await supabase.from("search_plans").update({ resume_fp: resumeFingerprint(resume) }).eq("status", "active");
  if (error) throw new PlanError(`Couldn't update your plan: ${error.message}`, 500);
}

/** Brings back an earlier version, as a new one, so nothing is lost. */
export async function restoreVersion(supabase: SupabaseClient, version: number): Promise<{ plan: SearchPlan; version: number }> {
  const state = await usableState(supabase);
  if (state.status !== "active") throw new PlanError("Approve your plan first.", 409);
  const old = await getPlanVersion(supabase, version);
  if (!old) throw new PlanError("That version is no longer saved.", 404);
  const restored = await activatePlan(supabase, old.plan, "undo", state.active.resumeFp);
  await closeInterview(supabase, "dropped", "change"); // it was about the plan that's now history
  return { plan: old.plan, version: restored };
}
