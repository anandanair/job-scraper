"use client";

import { useId, useState } from "react";
import { FileText, Loader2, MessageCircleQuestion, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import type { InterviewResult } from "@/lib/plan/interview/service";
import { interviewStage, type Interview } from "@/lib/plan/interview/types";
import { PLAN_LIMITS, type SearchPlan } from "@/lib/plan/types";
import { plainButton, primaryButton, quietButton } from "./buttons";
import { errorText, planRequest } from "./client";
import { FieldLabel, planInput } from "./fields";
import { EMPTY_ANSWER, hasAnswer, QuestionCard } from "./interview/QuestionCard";
import { PlanChangeReview } from "./PlanChangeReview";

type Action = "ask" | "resume" | "answer" | "next" | "revise" | "apply" | "discard";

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
  /** Load the plan again: it, or what is suggested, changed. */
  onChanged: () => Promise<void>;
  onPlanAgain: () => void;
}) {
  const id = useId();
  const [request, setRequest] = useState("");
  const [answer, setAnswer] = useState(EMPTY_ANSWER);
  const [busy, setBusy] = useState<Action | null>(null);
  const stage = interview ? interviewStage(interview) : null;

  const act = async (action: Action, body: Record<string, unknown> = {}) => {
    if (busy) return;
    if (hasUnsavedEdits) {
      toast("Save or discard your edits first.");
      return;
    }
    setBusy(action);
    try {
      const result = await planRequest<InterviewResult>("/changes", "POST", { action, revision: interview?.revision, ...body });
      if (result.failed) toast.error("The AI didn't answer", { description: "What you wrote is saved. Try again in a minute." });
      else if (result.unchanged) toast.success(action === "resume" ? "Your plan still fits your resume." : "Your plan already covers that.");
      else if (action === "apply") toast.success("Plan updated", { description: "The next search uses it." });
      setRequest("");
      setAnswer(EMPTY_ANSWER);
    } catch (err) {
      toast.error(errorText(err));
    }
    await onChanged().catch((err) => toast.error(errorText(err)));
    setBusy(null);
  };

  const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />;
  const asked = interview?.turns[0]?.question ? "" : interview?.turns[0]?.answer?.text ?? "";

  // The question comes before the suggestion: it can be about a suggestion that wasn't right yet.
  const question = stage === "question" ? interview?.turns.at(-1)?.question : null;
  if (question) {
    const submit = () => {
      if (hasAnswer(answer)) void act("answer", { answer });
    };
    return (
      <SettingsCard className="space-y-5 border-primary-border">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MessageCircleQuestion className="size-4 shrink-0 text-primary" aria-hidden /> One question before your plan changes
        </p>
        <QuestionCard key={interview?.revision} question={question} answer={answer} onChange={setAnswer} onSubmit={submit} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null || !hasAnswer(answer)} onClick={submit}>
            {busy === "answer" && spinner} Next
          </button>
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => void act("answer", { answer: { skipped: true } })}>
            No preference
          </button>
          <button type="button" className={quietButton} disabled={busy !== null} onClick={() => void act("discard")}>
            Never mind
          </button>
        </div>
      </SettingsCard>
    );
  }

  if (stage === "waiting") {
    return (
      <SettingsCard className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-foreground-secondary">
          {asked ? <>You asked: “{asked}”. The AI hasn&apos;t answered yet.</> : "The AI hasn't looked at your new resume yet."}
        </p>
        <div className="flex gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void act("next")}>
            {busy === "next" && spinner} Try again
          </button>
          <button type="button" className={quietButton} disabled={busy !== null} onClick={() => void act("discard")}>
            Never mind
          </button>
        </div>
      </SettingsCard>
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
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => void act("resume")}>
            {busy === "resume" && spinner} See suggested changes
          </button>
        </SettingsCard>
      )}
      <SettingsCard>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (request.trim()) void act("ask", { text: request });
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
              {busy === "ask" ? spinner : <Sparkles className="size-4" aria-hidden />} Change my plan
            </button>
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            {busy === "ask" ? (
              "Working out what changes. This can take up to a minute."
            ) : (
              <>
                Looking for something else entirely?{" "}
                <button type="button" className="font-semibold text-primary hover:underline cursor-pointer" disabled={busy !== null} onClick={onPlanAgain}>
                  Plan again from the start
                </button>
              </>
            )}
          </p>
        </form>
      </SettingsCard>
    </>
  );
}
