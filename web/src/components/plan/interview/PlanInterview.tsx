"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { InterviewResult } from "@/lib/plan/interview/service";
import { interviewStage, type Interview, type PlanBasics } from "@/lib/plan/interview/types";
import { PLAN_LIMITS } from "@/lib/plan/types";
import { plainButton, primaryButton, quietButton } from "../buttons";
import { errorText, planRequest } from "../client";
import { FieldLabel, planInput } from "../fields";
import { BasicsForm } from "./BasicsForm";
import { EMPTY_ANSWER, hasAnswer, QuestionCard } from "./QuestionCard";
import { Recap } from "./Recap";

/** The parts of the interview, for the page around it to lay out: only the body scrolls. */
export interface InterviewFrame {
  title: string;
  description: string;
  body: ReactNode;
  actions: ReactNode;
}

const WAITING: Record<string, string> = {
  start: "Reading your resume…",
  create: "Making your plan. This can take up to a minute…",
  simple: "Making your plan…",
  finish: "Summing up what you said…",
  correct: "Summing up again…",
  basics: "Saving…",
};

/** The planning interview: the basics, then the AI's questions one by one, then what it understood. */
export function PlanInterview({
  initial,
  initialBasics,
  dreamModeOn,
  setup = false,
  onFinished,
  onLeave,
  onStale,
  frame,
}: {
  /** An interview to go on with, or null to start one. */
  initial: Interview | null;
  initialBasics: PlanBasics;
  dreamModeOn: boolean;
  setup?: boolean;
  /** The plan is made and waits for review. */
  onFinished: () => Promise<void>;
  /** Leaves the interview; the answers are kept. */
  onLeave: () => void;
  /** It changed in another tab or on another device. */
  onStale: () => Promise<void>;
  frame: (parts: InterviewFrame) => ReactNode;
}) {
  const confirm = useConfirm();
  const [interview, setInterview] = useState(initial);
  const [basics, setBasics] = useState(initial?.basics ?? initialBasics);
  const [showBasics, setShowBasics] = useState(!initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [answer, setAnswer] = useState(EMPTY_ANSWER);
  const [correction, setCorrection] = useState<string | null>(null);
  const [dreamMode, setDreamMode] = useState(false);
  /** The step that failed, for trying it again. Making the plan is not an answer that is saved. */
  const [failed, setFailed] = useState<"next" | "create" | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const stage = interview ? interviewStage(interview) : null;
  const question = stage === "question" ? interview?.turns.at(-1)?.question : null;
  const number = interview?.turns.filter((t) => t.question).length ?? 0;
  const view = `${showBasics}-${stage}-${number}`;

  // A new question starts at its top, also for people who listen to the page.
  const firstView = useRef(view);
  useEffect(() => {
    if (view === firstView.current) return;
    firstView.current = "";
    top.current?.scrollIntoView({ block: "start" });
    top.current?.focus({ preventScroll: true });
  }, [view]);

  const act = async (action: string, body: Record<string, unknown> = {}) => {
    if (busy) return;
    setBusy(action);
    setFailed(null);
    try {
      const result = await planRequest<InterviewResult>("/interview", "POST", { action, revision: interview?.revision, setup, ...body });
      if (!result.interview) {
        await onFinished();
        return;
      }
      setInterview(result.interview);
      setBasics(result.interview.basics);
      setShowBasics(false);
      setAnswer(EMPTY_ANSWER);
      setCorrection(null);
      if (result.failed) setFailed(action === "create" ? "create" : "next");
    } catch (err) {
      toast.error(errorText(err));
      // It may have got further than this screen knows: show where it really is.
      if (interview) await onStale().catch(() => {});
    } finally {
      setBusy(null);
    }
  };

  const simplePlan = async () => {
    const ok = await confirm({
      title: "Make a simple plan?",
      description: "It uses the basics and your resume, without the AI. You can add the rest yourself, or plan again later.",
      confirmLabel: "Make a simple plan",
      cancelLabel: "Go back",
    });
    if (ok) await act("simple");
  };

  const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />;
  const leave = (
    <p className="text-center text-sm text-muted-foreground">
      <button type="button" className="font-semibold text-primary hover:underline cursor-pointer" onClick={onLeave}>
        {setup ? "Back to your resume" : "Leave for now"}
      </button>{" "}
      You can go on here later.
    </p>
  );

  if (busy && busy !== "basics") {
    return frame({
      title: busy === "create" || busy === "simple" ? "Almost done" : "Planning your search",
      description: "Your answers are saved as you go.",
      body: (
        <div ref={top} tabIndex={-1} role="status" className="flex min-h-48 items-center justify-center gap-2.5 text-sm text-muted-foreground outline-none">
          {spinner} {WAITING[busy] ?? "Thinking about your answer…"}
        </div>
      ),
      actions: null,
    });
  }

  if (showBasics) {
    return frame({
      title: "The basics",
      description: "A few facts first. Then the AI asks about the rest, one question at a time.",
      body: (
        <div ref={top} tabIndex={-1} className="outline-none">
          <SettingsCard>
            <BasicsForm basics={basics} onChange={setBasics} />
          </SettingsCard>
        </div>
      ),
      actions: (
        <>
          <button
            type="button"
            className={quietButton}
            disabled={busy !== null}
            onClick={() => {
              if (!interview) return onLeave();
              setBasics(interview.basics);
              setShowBasics(false);
            }}
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </button>
          <button
            type="button"
            className={`${primaryButton} ml-auto`}
            disabled={busy !== null || !basics.place}
            onClick={() => void act(interview ? "basics" : "start", { basics })}
          >
            {busy ? spinner : !interview && <Sparkles className="size-4" aria-hidden />}
            {interview ? "Save" : "Start the interview"}
          </button>
        </>
      ),
    });
  }

  if (failed || stage === "waiting") {
    return frame({
      title: "Planning your search",
      description: "Your answers are saved.",
      body: (
        <div ref={top} tabIndex={-1} className="outline-none">
          <SettingsCard className="space-y-4 text-center">
            <p className="text-sm text-foreground-secondary">
              {failed ? "The AI didn't answer. It may be busy, or your key may have reached its limit." : "Ready to go on where you stopped."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={primaryButton} onClick={() => void act(failed === "create" ? "create" : "next", { dreamMode })}>
                <RefreshCw className="size-4" aria-hidden /> {failed ? "Try again" : "Continue"}
              </button>
              {failed && (
                <button type="button" className={plainButton} onClick={() => void simplePlan()}>
                  Use a simple plan
                </button>
              )}
            </div>
          </SettingsCard>
        </div>
      ),
      actions: (
        <button type="button" className={quietButton} onClick={onLeave}>
          <ArrowLeft className="size-4" aria-hidden /> Leave for now
        </button>
      ),
    });
  }

  if (stage === "recap" && interview?.recap) {
    return frame({
      title: "Did I get this right?",
      description: "Your plan is made from this, so it's worth a careful look.",
      body: (
        <div ref={top} tabIndex={-1} className="space-y-4 outline-none">
          <Recap
            recap={interview.recap}
            onChangeBasics={() => setShowBasics(true)}
            dreamMode={interview.recap.companyMatters && !dreamModeOn ? dreamMode : undefined}
            onDreamMode={setDreamMode}
          />
          {correction !== null && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (correction.trim()) void act("correct", { text: correction });
              }}
            >
              <FieldLabel htmlFor="plan-correction">What&apos;s not right?</FieldLabel>
              <textarea
                id="plan-correction"
                autoFocus
                rows={3}
                value={correction}
                maxLength={PLAN_LIMITS.request}
                onChange={(e) => setCorrection(e.target.value)}
                className={`${planInput} resize-y py-2.5`}
              />
              <div className="flex gap-2">
                <button type="submit" className={primaryButton} disabled={!correction.trim()}>
                  Send
                </button>
                <button type="button" className={quietButton} onClick={() => setCorrection(null)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          {leave}
        </div>
      ),
      actions: (
        <>
          <button type="button" className={quietButton} onClick={() => void act("back")} disabled={number === 0}>
            <ArrowLeft className="size-4" aria-hidden /> Back
          </button>
          <button type="button" className={plainButton} onClick={() => setCorrection("")} disabled={correction !== null}>
            Something&apos;s off
          </button>
          <button type="button" className={plainButton} onClick={() => void act("more")}>
            Ask me more
          </button>
          <button type="button" className={`${primaryButton} ml-auto`} onClick={() => void act("create", { dreamMode })}>
            <Sparkles className="size-4" aria-hidden /> Create my plan
          </button>
        </>
      ),
    });
  }

  if (!question) return null;
  const submit = () => {
    if (hasAnswer(answer)) void act("answer", { answer });
  };
  return frame({
    title: "Planning your search",
    description: `Question ${number}. Your answers are saved as you go.`,
    body: (
      <div ref={top} tabIndex={-1} className="space-y-4 outline-none">
        <SettingsCard>
          <QuestionCard key={number} question={question} answer={answer} onChange={setAnswer} onSubmit={submit} />
        </SettingsCard>
        {leave}
      </div>
    ),
    actions: (
      <>
        <button type="button" className={quietButton} onClick={() => (number > 1 ? void act("back") : setShowBasics(true))}>
          <ArrowLeft className="size-4" aria-hidden /> Back
        </button>
        <button type="button" className={quietButton} onClick={() => void act("finish")}>
          Finish now
        </button>
        <button type="button" className={`${plainButton} ml-auto`} onClick={() => void act("answer", { answer: { skipped: true } })}>
          No preference
        </button>
        <button type="button" className={primaryButton} disabled={!hasAnswer(answer)} onClick={submit}>
          Next
        </button>
      </>
    ),
  });
}
