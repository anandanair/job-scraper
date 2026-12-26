"use client";

import { useId, useState, type ReactNode } from "react";
import { FileText, MessageCircleQuestion, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import type { InterviewResult } from "@/lib/plan/interview/service";
import { canChangeAnswer, changeAnswer, said } from "@/lib/plan/interview/engine";
import { interviewStage, type Interview, type InterviewAnswer, type InterviewTurn } from "@/lib/plan/interview/types";
import { PLAN_LIMITS, type SearchPlan } from "@/lib/plan/types";
import { plainButton, primaryButton, quietButton } from "./buttons";
import { errorText, planRequest } from "./client";
import { FieldLabel, planInput } from "./fields";
import { Conversation, Thinking } from "./interview/Conversation";
import { EMPTY_ANSWER, hasAnswer, QuestionCard } from "./interview/QuestionCard";
import { useAnswerDraft } from "./interview/useAnswerDraft";
import { useAnswerEdit } from "./interview/useAnswerEdit";
import { PlanChangeReview } from "./PlanChangeReview";

type Action = "ask" | "resume" | "answer" | "change" | "next" | "revise" | "apply" | "discard";

const WORKING_OUT = "Working out what changes in your plan…";
/** What the AI does after a step in the conversation, for `Thinking`. */
const THINKING_ABOUT: Partial<Record<Action, string[]>> = {
  ask: ["Reading what you want…", WORKING_OUT],
  resume: ["Reading your new resume…", WORKING_OUT],
  answer: ["Reading your answer…", WORKING_OUT],
  change: ["Reading your new answer…", WORKING_OUT],
  next: [WORKING_OUT],
};

/**
 * Changing an approved plan: say what's different, answer a question if the AI has one, then
 * decide on the plan before and after. It works on the saved plan, so it waits for unsaved edits.
 */
export function PlanChange({
  plan,
  proposal,
  interview,
  resumeChanged,
  hasUnsavedEdits,
  onRunning,
  onChanged,
  onPlanAgain,
}: {
  /** The plan in use. */
  plan: SearchPlan;
  proposal: SearchPlan | null;
  /** The open conversation about a change, if there is one. */
  interview: Interview | null;
  resumeChanged: boolean;
  hasUnsavedEdits: boolean;
  /** A step is being worked on, and the plan loads again after it: edits made meanwhile would be lost. */
  onRunning: (running: boolean) => void;
  /** Load the plan again: it, or what is suggested, changed. */
  onChanged: () => Promise<void>;
  onPlanAgain: () => void;
}) {
  const id = useId();
  const [request, setRequest] = useState("");
  const [answer, setAnswer] = useAnswerDraft(interview);
  /** The conversation as it will be, to look at while the AI is thinking. */
  const [sent, setSent] = useState<InterviewTurn[] | null>(null);
  const turns = interview?.turns ?? [];
  const edit = useAnswerEdit(turns);
  const [busy, setBusy] = useState<Action | null>(null);
  const stage = interview ? interviewStage(interview) : null;

  const act = async (action: Action, body: Record<string, unknown> = {}, shown?: InterviewTurn[]) => {
    if (busy) return;
    if (hasUnsavedEdits) {
      toast("Save or discard your edits first.");
      return;
    }
    setBusy(action);
    onRunning(true);
    setSent(shown ?? null);
    try {
      const result = await planRequest<InterviewResult>("/changes", "POST", { action, revision: interview?.revision, ...body });
      if (result.failed) toast.error("The AI didn't answer", { description: "What you wrote is saved. Try again in a minute." });
      else if (result.unchanged) toast.success(action === "resume" ? "Your plan still fits your resume." : "Your plan already covers that.");
      else if (action === "apply") toast.success("Plan updated", { description: "The next search uses it." });
      setRequest("");
      setAnswer(EMPTY_ANSWER);
      edit.close();
    } catch (err) {
      toast.error(errorText(err));
    }
    await onChanged().catch((err) => toast.error(errorText(err)));
    setSent(null);
    setBusy(null);
    onRunning(false);
  };

  const saveEdit = async (raw: InterviewAnswer) => {
    const change = await edit.finish(raw);
    if (change) await act("change", { turn: change.at, answer: change.answer }, change.turns);
  };

  const asked = turns[0]?.question ? "" : (turns[0]?.answer?.text ?? "");

  const talk = (now: ReactNode) => (
    <SettingsCard className="space-y-5 border-primary-border">
      <Conversation
        turns={sent ?? turns}
        canChange={(at) => busy === null && interview !== null && canChangeAnswer(interview, at)}
        onChange={edit.open}
        editing={busy === null ? edit.at : null}
        editor={
          edit.question &&
          edit.answer && (
            <div className="space-y-5 rounded-xl border border-border p-4">
              <QuestionCard
                key={edit.at}
                question={{ ...edit.question, reaction: "" }}
                answer={edit.answer}
                onChange={edit.set}
                onSubmit={() => edit.ready && edit.answer && void saveEdit(edit.answer)}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryButton} disabled={!edit.ready} onClick={() => edit.answer && void saveEdit(edit.answer)}>
                  Next
                </button>
                <button type="button" className={plainButton} onClick={() => void saveEdit({ ...EMPTY_ANSWER, skipped: true })}>
                  No preference
                </button>
                <button type="button" className={quietButton} onClick={edit.close}>
                  Cancel
                </button>
              </div>
            </div>
          )
        }
      />
      {now}
    </SettingsCard>
  );

  if (busy && THINKING_ABOUT[busy]) return talk(<Thinking key={busy} lines={THINKING_ABOUT[busy]} />);
  if (edit.question) return talk(null);

  // The question comes before the suggestion: it can be about a suggestion that wasn't right yet.
  const question = stage === "question" ? turns.at(-1)?.question : null;
  if (question) {
    const answered = (a: InterviewAnswer) => changeAnswer(turns, turns.length - 1, a);
    const submit = () => {
      if (hasAnswer(answer)) void act("answer", { answer }, answered(answer));
    };
    return talk(
      <div className="space-y-5">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MessageCircleQuestion className="size-4 shrink-0 text-primary" aria-hidden /> One question before your plan changes
        </p>
        <QuestionCard key={interview?.revision} question={question} answer={answer} onChange={setAnswer} onSubmit={submit} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null || !hasAnswer(answer)} onClick={submit}>
            Next
          </button>
          <button
            type="button"
            className={plainButton}
            disabled={busy !== null}
            onClick={() => void act("answer", { answer: { skipped: true } }, answered({ ...EMPTY_ANSWER, skipped: true }))}
          >
            No preference
          </button>
          <button type="button" className={quietButton} disabled={busy !== null} onClick={() => void act("discard")}>
            Never mind
          </button>
        </div>
      </div>
    );
  }

  if (stage === "waiting") {
    return talk(
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-foreground-secondary">The AI hasn&apos;t answered yet.</p>
        <div className="flex gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void act("next")}>
            Continue
          </button>
          <button type="button" className={quietButton} disabled={busy !== null} onClick={() => void act("discard")}>
            Never mind
          </button>
        </div>
      </div>
    );
  }

  if (proposal) {
    return (
      <PlanChangeReview
        key={interview?.revision}
        before={plan}
        after={proposal}
        request={asked}
        busy={busy === "apply" || busy === "revise" || busy === "discard" ? busy : null}
        onApply={() => void act("apply")}
        onRevise={(text) => void act("revise", { text })}
        onDiscard={() => void act("discard")}
      />
    );
  }

  return (
    <>
      {resumeChanged && (
        <SettingsCard className="flex flex-wrap items-center justify-between gap-3 border-info-border bg-info-soft/40">
          <p className="flex items-center gap-2 text-sm text-foreground">
            <FileText className="size-4 shrink-0 text-info" aria-hidden />
            Your resume changed since you approved this plan.
          </p>
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => void act("resume", {}, [said("")])}>
            See suggested changes
          </button>
        </SettingsCard>
      )}
      <SettingsCard>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (request.trim()) void act("ask", { text: request }, [said(request.trim())]);
          }}
        >
          <FieldLabel htmlFor={id} hint="Say it in your own words. You'll see your plan before and after, and decide.">
            Want something different?
          </FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id={id}
              type="text"
              value={request}
              maxLength={PLAN_LIMITS.request}
              enterKeyHint="send"
              autoComplete="off"
              disabled={busy !== null}
              onChange={(e) => setRequest(e.target.value)}
              placeholder="e.g. Also look for part-time teaching work"
              className={`${planInput} h-11 md:h-9`}
            />
            <button type="submit" className={`${primaryButton} shrink-0`} disabled={busy !== null || !request.trim()}>
              <Sparkles className="size-4" aria-hidden /> Change my plan
            </button>
          </div>
          <p className="text-sm text-muted-foreground">
            Looking for something else entirely?{" "}
            <button type="button" className="font-semibold text-primary hover:underline cursor-pointer" disabled={busy !== null} onClick={onPlanAgain}>
              Plan again from the start
            </button>
          </p>
        </form>
      </SettingsCard>
    </>
  );
}
