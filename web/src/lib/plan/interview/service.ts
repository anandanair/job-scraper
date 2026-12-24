import type { SupabaseClient } from "@supabase/supabase-js";
import type { SuggestionLLM } from "@/lib/setup/searchSuggestions";
import { draftPlan } from "../draft";
import { planFromSettings } from "../from-settings";
import { isResumeCheck, nextChangeStep, type ChangeStep } from "../propose";
import { resumeFingerprint } from "../resume-fp";
import { CHANGED_ELSEWHERE, noteResumeSeen, PlanError, readResume, readSettings, usableState } from "../service";
import { activatePlan, deleteDraft, saveDraft } from "../store";
import { emptyPlan, PLAN_LIMITS, type SearchPlan } from "../types";
import { cleanBlock, planProblems } from "../validate";
import { ASK_MORE, askAbout, canChangeAnswer, changeAnswer, isPickedTopic, said, sameAnswer, sanitizeAnswer, sanitizeBasics, withoutOpenQuestion } from "./engine";
import { nextInterviewStep, type InterviewStep } from "./prompt";
import { closeInterview, createInterview, getOpenInterview, updateInterview } from "./store";
import { basicsFromPlan, interviewStage, type Interview, type InterviewKind, type InterviewTurn } from "./types";

/** Where the conversation is after an action. */
export interface InterviewResult {
  /** Null once it's finished. */
  interview: Interview | null;
  /** The AI gave no usable answer. Everything the user said is saved, so "next" tries again. */
  failed?: boolean;
  /** Nothing in the plan had to change. */
  unchanged?: boolean;
}

const textFrom = (raw: unknown): string => {
  const text = cleanBlock(raw, PLAN_LIMITS.request);
  if (!text) throw new PlanError("Write what you'd like to change.", 400);
  return text;
};

async function openInterview(supabase: SupabaseClient, kind: InterviewKind): Promise<Interview> {
  const interview = await getOpenInterview(supabase);
  if (!interview || interview.kind !== kind) throw new PlanError(CHANGED_ELSEWHERE, 409);
  return interview;
}

/** The open interview, if it is still the one the user sees. */
async function current(supabase: SupabaseClient, kind: InterviewKind, revision: unknown): Promise<Interview> {
  const interview = await openInterview(supabase, kind);
  if (interview.revision !== revision) throw new PlanError(CHANGED_ELSEWHERE, 409);
  return interview;
}

const running = new Map<string, Promise<InterviewResult>>();

/**
 * One AI call per step. Someone who leaves while the AI is thinking and comes back waits for the
 * call that is still running, instead of paying for a second one.
 */
function once(step: string, { id, revision }: Interview, work: () => Promise<InterviewResult>): Promise<InterviewResult> {
  const key = `${step}:${id}:${revision}`;
  const busy = running.get(key);
  if (busy) return busy;
  const started = work().finally(() => running.delete(key));
  running.set(key, started);
  return started;
}

async function save(supabase: SupabaseClient, interview: Interview, changes: Parameters<typeof updateInterview>[2]): Promise<Interview> {
  const saved = await updateInterview(supabase, interview, changes);
  if (!saved) throw new PlanError(CHANGED_ELSEWHERE, 409);
  return saved;
}

/** Fills in the answer to the open question. */
function answered(interview: Interview, raw: unknown): InterviewTurn[] {
  const last = interview.turns.at(-1);
  if (interviewStage(interview) !== "question" || !last) throw new PlanError(CHANGED_ELSEWHERE, 409);
  return [...interview.turns.slice(0, -1), { ...last, answer: sanitizeAnswer(raw, last.question) }];
}

/** The turns after changing an earlier answer, or null when it stays the same. */
function changedAnswer(interview: Interview, at: unknown, raw: unknown): InterviewTurn[] | null {
  if (!Number.isInteger(at) || !canChangeAnswer(interview, at as number)) throw new PlanError(CHANGED_ELSEWHERE, 409);
  const turn = interview.turns[at as number];
  const answer = sanitizeAnswer(raw, turn.question);
  return turn.answer && sameAnswer(turn.answer, answer) ? null : changeAnswer(interview.turns, at as number, answer);
}

// ---------------------------------------------------------------------------------------------
// The interview a whole plan is made from
// ---------------------------------------------------------------------------------------------

/** The plan the interview starts from. */
async function planSoFar(supabase: SupabaseClient): Promise<SearchPlan> {
  const state = await usableState(supabase);
  return state.status === "active" ? state.active.plan : state.status === "draft" ? state.draft.plan : emptyPlan();
}

/** Lets the AI ask the next question or sum up. The answers are already saved by now. */
const advance = async (supabase: SupabaseClient, interview: Interview, llm: SuggestionLLM): Promise<InterviewResult> =>
  interviewStage(interview) === "waiting" ? once("next", interview, () => askNext(supabase, interview, llm)) : { interview };

async function askNext(supabase: SupabaseClient, interview: Interview, llm: SuggestionLLM): Promise<InterviewResult> {
  let step: InterviewStep;
  try {
    const { basics, turns, nextStep } = interview;
    step = await nextInterviewStep({ resume: await readResume(supabase), basics, turns, current: await planSoFar(supabase) }, nextStep, llm);
  } catch (err) {
    if (err instanceof PlanError) throw err;
    console.warn("[Plan] The interview got no answer from the AI:", (err as Error)?.message);
    return { interview, failed: true };
  }
  return {
    interview: await save(
      supabase,
      interview,
      "question" in step ? { turns: [...interview.turns, { question: step.question, answer: null }] } : { recap: step.recap }
    ),
  };
}

/** Makes the plan and shows it for review: as the draft, or next to the plan in use. */
async function finish(supabase: SupabaseClient, interview: Interview, llm: SuggestionLLM | null, dreamMode: boolean): Promise<InterviewResult> {
  const state = await usableState(supabase);
  const { plan, source } = await draftPlan(
    {
      resume: await readResume(supabase),
      basics: interview.basics,
      turns: interview.turns,
      brief: interview.recap?.brief ?? "",
      current: await planSoFar(supabase),
    },
    llm
  );
  if (llm && source === "rules") return { interview, failed: true };
  // Claim it first: a plan made in another tab in the meantime must not be replaced.
  await save(supabase, interview, {});
  const origin = state.status === "draft" && state.draft.origin === "setup" ? "setup" : "interview";
  await saveDraft(supabase, { plan: dreamMode ? { ...plan, dreamMode } : plan, origin });
  await closeInterview(supabase, "done");
  return { interview: null };
}

/** One step of the planning interview. Body: { action, revision, ... } */
export async function interviewAction(supabase: SupabaseClient, body: Record<string, unknown>, llm: SuggestionLLM): Promise<InterviewResult> {
  if (body.action === "start") {
    const state = await usableState(supabase);
    if (state.status === "active" && state.draft) throw new PlanError("Decide on the suggested plan first.", 409);
    const basics = sanitizeBasics(body.basics);
    if (state.status === "none") {
      // A new database comes with sample job titles in its settings. They are not the user's.
      const setup = body.setup === true;
      await saveDraft(supabase, {
        plan: setup ? emptyPlan() : planFromSettings(await readSettings(supabase)),
        origin: setup ? "setup" : "upgrade",
      });
    }
    return advance(supabase, await createInterview(supabase, { kind: "full", basics }), llm);
  }

  // Only asks where the conversation is, which may be further than the screen knows.
  if (body.action === "next") return advance(supabase, await openInterview(supabase, "full"), llm);
  // Stopping counts however far the AI got in the meantime.
  if (body.action === "drop") {
    await closeInterview(supabase, "dropped", "full");
    return { interview: null };
  }

  const interview = await current(supabase, "full", body.revision);
  const go = async (changes: Parameters<typeof updateInterview>[2]) => advance(supabase, await save(supabase, interview, changes), llm);
  switch (body.action) {
    case "answer":
      return go({ turns: answered(interview, body.answer), nextStep: isPickedTopic(interview.turns, interview.turns.length - 1) ? "recap" : "any" });
    case "change": {
      const turns = changedAnswer(interview, body.turn, body.answer);
      return turns ? go({ turns, recap: null, nextStep: isPickedTopic(turns, turns.length - 1) ? "recap" : "any" }) : { interview };
    }
    case "finish":
      // An answer that was picked but not sent yet counts too.
      return go({ turns: body.answer ? answered(interview, body.answer) : withoutOpenQuestion(interview.turns), nextStep: "recap" });
    case "correct":
      return go({ turns: [...interview.turns, said(textFrom(body.text))], recap: null, nextStep: "recap" });
    case "more": {
      const topic = interview.recap?.missing.find((t) => t === body.topic);
      return go({ turns: [...interview.turns, said(topic ? askAbout(topic) : ASK_MORE)], recap: null, nextStep: "question" });
    }
    case "basics":
      return go({ basics: sanitizeBasics(body.basics), ...(interview.recap ? { recap: null, nextStep: "recap" as const } : {}) });
    case "create":
      if (!interview.recap) throw new PlanError(CHANGED_ELSEWHERE, 409);
      return once("create", interview, () => finish(supabase, interview, llm, body.dreamMode === true));
    case "simple":
      return finish(supabase, interview, null, false);
    default:
      throw new PlanError("Unknown step.", 400);
  }
}

// ---------------------------------------------------------------------------------------------
// Something different in the plan there is
// ---------------------------------------------------------------------------------------------

async function activeState(supabase: SupabaseClient) {
  const state = await usableState(supabase);
  if (state.status !== "active") throw new PlanError("Approve your plan first.", 409);
  return state;
}

/** Lets the AI ask back, or suggest the changed plan. */
const advanceChange = async (supabase: SupabaseClient, interview: Interview, llm: SuggestionLLM): Promise<InterviewResult> =>
  interviewStage(interview) === "waiting" ? once("change", interview, () => suggestChange(supabase, interview, llm)) : { interview };

async function suggestChange(supabase: SupabaseClient, interview: Interview, llm: SuggestionLLM): Promise<InterviewResult> {
  const { active, draft } = await activeState(supabase);
  const resume = await readResume(supabase);
  let step: ChangeStep;
  try {
    step = await nextChangeStep({ plan: draft?.plan ?? active.plan, resume, turns: interview.turns }, llm);
  } catch (err) {
    console.warn("[Plan] Couldn't change the plan:", (err as Error)?.message);
    return { interview, failed: true };
  }
  if ("question" in step) return { interview: await save(supabase, interview, { turns: [...interview.turns, { question: step.question, answer: null }] }) };
  // The changed plan is shown from its own row; the recap only marks that it is there.
  const shown = (plan: SearchPlan) => ({ recap: { brief: plan.brief || "-", missing: [], clashes: [], companyMatters: false } });
  if ("plan" in step) {
    const saved = await save(supabase, interview, shown(step.plan));
    await saveDraft(supabase, { plan: step.plan, origin: draft?.origin ?? "proposal" });
    return { interview: saved };
  }
  if (draft) return { interview: await save(supabase, interview, shown(draft.plan)), unchanged: true };
  await closeInterview(supabase, "done", "change");
  if (isResumeCheck(interview.turns)) await noteResumeSeen(supabase, resume);
  return { interview: null, unchanged: true };
}

/** One step of changing the approved plan. Body: { action, revision, ... } */
export async function changeAction(supabase: SupabaseClient, body: Record<string, unknown>, llm: SuggestionLLM): Promise<InterviewResult> {
  const { active, draft } = await activeState(supabase);
  const start = async (text: string) =>
    advanceChange(supabase, await createInterview(supabase, { kind: "change", basics: basicsFromPlan(active.plan), turns: [said(text)] }), llm);
  const go = async (interview: Interview, changes: Parameters<typeof updateInterview>[2]) =>
    advanceChange(supabase, await save(supabase, interview, changes), llm);

  switch (body.action) {
    case "ask":
    case "resume":
      if (draft) throw new PlanError("Decide on the suggested plan first.", 409);
      return start(body.action === "ask" ? textFrom(body.text) : "");
    case "next":
      return advanceChange(supabase, await openInterview(supabase, "change"), llm);
    case "answer": {
      const interview = await current(supabase, "change", body.revision);
      return go(interview, { turns: answered(interview, body.answer) });
    }
    case "change": {
      const interview = await current(supabase, "change", body.revision);
      const turns = changedAnswer(interview, body.turn, body.answer);
      return turns ? go(interview, { turns }) : { interview };
    }
    case "revise": {
      if (!draft) throw new PlanError(CHANGED_ELSEWHERE, 409);
      const text = textFrom(body.text);
      const interview = await getOpenInterview(supabase);
      // A plan from an interview has no conversation about changes yet.
      return interview?.kind === "change" ? go(interview, { turns: [...interview.turns, said(text)], recap: null }) : start(text);
    }
    case "apply": {
      if (!draft) throw new PlanError(CHANGED_ELSEWHERE, 409);
      const [problem] = planProblems(draft.plan);
      if (problem) throw new PlanError(problem, 400);
      await activatePlan(supabase, draft.plan, draft.origin, resumeFingerprint(await readResume(supabase)));
      await closeInterview(supabase, "done", "change");
      return { interview: null };
    }
    case "discard": {
      const interview = await getOpenInterview(supabase);
      await deleteDraft(supabase);
      await closeInterview(supabase, "dropped", "change");
      if (interview?.kind === "change" && isResumeCheck(interview.turns)) await noteResumeSeen(supabase, await readResume(supabase));
      return { interview: null };
    }
    default:
      throw new PlanError("Unknown step.", 400);
  }
}
