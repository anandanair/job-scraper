"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { InterviewResult } from "@/lib/plan/interview/service";
import { ASK_MORE, askAbout, canChangeAnswer, changeAnswer, isPickedTopic, said, withoutOpenQuestion } from "@/lib/plan/interview/engine";
import { interviewStage, type Interview, type InterviewAnswer, type InterviewTurn, type PlanBasics } from "@/lib/plan/interview/types";
import { PLAN_LIMITS } from "@/lib/plan/types";
import { plainButton, primaryButton, quietButton } from "../buttons";
import { errorText, planRequest } from "../client";
import { FieldLabel, planInput } from "../fields";
import { BasicsForm } from "./BasicsForm";
import { Conversation, Thinking, THINKING } from "./Conversation";
import { EMPTY_ANSWER, hasAnswer, QuestionCard } from "./QuestionCard";
import { Recap } from "./Recap";
import { useAnswerDraft } from "./useAnswerDraft";
import { useAnswerEdit } from "./useAnswerEdit";

/** The parts of the interview, for the page around it to lay out: only the body scrolls. */
export interface InterviewFrame {
  title: string;
  description: string;
  body: ReactNode;
  actions: ReactNode;
}

const SAVED = "Your answers are saved as you go.";
/** Keeps what comes into view clear of the buttons that stick to the bottom in Settings. */
const part = "scroll-mt-4 scroll-mb-24 outline-none";

/** The planning interview: the basics, then a conversation with the AI, then what it understood. */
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
  /** It may have changed in another tab or on another device. Gives the open interview, if there still is one. */
  onStale: () => Promise<Interview | null>;
  frame: (parts: InterviewFrame) => ReactNode;
}) {
  const confirm = useConfirm();
  const [interview, setInterview] = useState(initial);
  const [basics, setBasics] = useState(initial?.basics ?? initialBasics);
  const [showBasics, setShowBasics] = useState(!initial);
  const waitsAtFirst = initial !== null && interviewStage(initial) === "waiting";
  const [busy, setBusy] = useState<string | null>(waitsAtFirst ? "next" : null);
  const [sent, setSent] = useState<InterviewTurn[] | null>(null);
  const [answer, setAnswer] = useAnswerDraft(interview);
  const [correction, setCorrection] = useState<string | null>(null);
  const [dreamMode, setDreamMode] = useState(false);
  /** The step that failed, for trying it again. Making the plan is not an answer that is saved. */
  const [failed, setFailed] = useState<"next" | "create" | null>(null);
  const top = useRef<HTMLDivElement>(null);
  /** False once the user left. The AI's answer is saved then, and shown when they come back. */
  const here = useRef(true);

  const turns = interview?.turns ?? [];
  const stage = interview ? interviewStage(interview) : null;
  const question = stage === "question" ? turns.at(-1)?.question : null;
  const number = turns.filter((t) => t.question).length;
  const edit = useAnswerEdit(turns);

  /** `shown` is the conversation as it will be, to look at while the AI is thinking. */
  const run = async (action: string, body: Record<string, unknown> = {}, shown?: InterviewTurn[]) => {
    setBusy(action);
    setSent(shown ?? null);
    setFailed(null);
    try {
      const result = await planRequest<InterviewResult>("/interview", "POST", { action, revision: interview?.revision, setup, ...body });
      if (action !== "basics") setAnswer(EMPTY_ANSWER);
      if (!here.current) return;
      if (!result.interview) {
        await onFinished();
        return;
      }
      setInterview(result.interview);
      setBasics(result.interview.basics);
      setShowBasics(false);
      edit.close();
      setCorrection(null);
      if (result.failed) setFailed(action === "create" ? "create" : "next");
    } catch (err) {
      if (!here.current) return;
      toast.error(errorText(err));
      // It may have got further than this screen knows: show where it really is.
      if (interview) {
        try {
          const now = await onStale();
          setInterview(now);
          if (now?.revision !== interview.revision) edit.close();
          if (!now) setShowBasics(true);
        } catch {
          // No connection: everything on this screen is still here to send again.
        }
      }
    } finally {
      setSent(null);
      setBusy(null);
    }
  };

  const act = async (action: string, body?: Record<string, unknown>, shown?: InterviewTurn[]) => {
    if (!busy) await run(action, body, shown);
  };

  const saveEdit = async (raw: InterviewAnswer) => {
    const change = await edit.finish(raw);
    if (change) await act("change", { turn: change.at, answer: change.answer }, change.turns);
  };

  // Coming back while it's the AI's turn: get the question it was working on.
  const resumed = useRef(false);
  useEffect(() => {
    here.current = true;
    if (waitsAtFirst && !resumed.current) {
      resumed.current = true;
      void run("next");
    }
    return () => {
      here.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);

  const view = `${showBasics}-${busy}-${edit.at}-${stage}-${number}`;

  // Each new part comes into view, also for people who listen to the page.
  const firstView = useRef(initial ? "" : view);
  useEffect(() => {
    if (view === firstView.current) return;
    firstView.current = "";
    top.current?.scrollIntoView({ block: "nearest" });
    top.current?.focus({ preventScroll: true });
  }, [view]);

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
  const leaveLabel = setup ? "Back to your resume" : "Leave for now";
  const leave = (
    <p className="text-center text-sm text-muted-foreground">
      <button type="button" className="font-semibold text-primary hover:underline cursor-pointer" onClick={onLeave}>
        {leaveLabel}
      </button>{" "}
      You can go on here later.
    </p>
  );
  const leaveButton = (
    <button type="button" className={quietButton} onClick={onLeave}>
      <ArrowLeft className="size-4" aria-hidden /> {leaveLabel}
    </button>
  );

  if (busy === "create" || busy === "simple") {
    return frame({
      title: "Almost done",
      description: SAVED,
      body: (
        <div ref={top} tabIndex={-1} role="status" className={`flex min-h-48 items-center justify-center gap-2.5 text-sm text-muted-foreground ${part}`}>
          {spinner} {busy === "create" ? "Making your plan. This can take up to a minute…" : "Making your plan…"}
        </div>
      ),
      // No way out here: edits to the plan so far would mix with the one being made.
      actions: null,
    });
  }

  // With a question open, saving the basics takes a moment. Otherwise the AI goes on from them.
  const thinking = busy !== null && !(busy === "basics" && stage === "question");

  if (showBasics && !thinking) {
    return frame({
      title: "The basics",
      description: "A few facts first. Then the AI asks about the rest, one question at a time.",
      body: (
        <div ref={top} tabIndex={-1} className={part}>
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
            onClick={() => {
              if (interview && JSON.stringify(basics) === JSON.stringify(interview.basics)) setShowBasics(false);
              else void act(interview ? "basics" : "start", { basics });
            }}
          >
            {busy ? spinner : !interview && <Sparkles className="size-4" aria-hidden />}
            {interview ? "Save" : "Plan my search"}
          </button>
        </>
      ),
    });
  }

  /** The conversation so far, with the part that needs the user below it. */
  const talk = (now: ReactNode) => (
    <div className="space-y-5">
      <Conversation
        basics={busy === "start" || busy === "basics" ? basics : interview?.basics}
        onChangeBasics={thinking ? undefined : () => setShowBasics(true)}
        turns={sent ?? turns}
        canChange={(at) => !thinking && interview !== null && canChangeAnswer(interview, at)}
        onChange={edit.open}
        editing={thinking ? null : edit.at}
        editor={
          edit.question &&
          edit.answer && (
            <div ref={top} tabIndex={-1} className={part}>
              <SettingsCard className="border-primary-border">
                <QuestionCard
                  key={edit.at}
                  question={{ ...edit.question, reaction: "" }}
                  answer={edit.answer}
                  onChange={edit.set}
                  onSubmit={() => edit.ready && edit.answer && void saveEdit(edit.answer)}
                />
              </SettingsCard>
            </div>
          )
        }
      />
      {now}
    </div>
  );

  if (thinking) {
    const summingUp = (busy === "answer" || busy === "change") && isPickedTopic(turns, edit.at ?? turns.length - 1);
    const lines = summingUp ? THINKING.finish : busy === "basics" && stage !== "recap" ? THINKING.next : THINKING[busy];
    return frame({
      title: "Planning your search",
      description: `${SAVED} You can leave, and the AI goes on.`,
      body: talk(
        <div ref={top} tabIndex={-1} className={part}>
          <Thinking key={busy} lines={lines ?? THINKING.next} />
        </div>
      ),
      actions: leaveButton,
    });
  }

  /** Opens the answer before this place, or the basics when there is none. */
  const goBack = (before: number) => {
    const at = turns.slice(0, before).findLastIndex((t) => t.question && t.answer);
    if (at >= 0) edit.open(at);
    else setShowBasics(true);
  };
  const backButton = (before: number) => (
    <button type="button" className={quietButton} onClick={() => goBack(before)}>
      <ArrowLeft className="size-4" aria-hidden /> Back
    </button>
  );

  if (edit.at !== null && edit.question && edit.answer) {
    const changed = edit.answer;
    return frame({
      title: "Change your answer",
      description: "If you keep it as it is, nothing else changes.",
      body: talk(null),
      actions: (
        <>
          {backButton(edit.at)}
          <button type="button" className={quietButton} onClick={edit.close}>
            Cancel
          </button>
          <button type="button" className={`${plainButton} ml-auto`} onClick={() => void saveEdit({ ...EMPTY_ANSWER, skipped: true })}>
            No preference
          </button>
          <button type="button" className={primaryButton} disabled={!edit.ready} onClick={() => void saveEdit(changed)}>
            Next
          </button>
        </>
      ),
    });
  }

  if (failed || stage === "waiting") {
    return frame({
      title: "Planning your search",
      description: "Your answers are saved.",
      body: talk(
        <div ref={top} tabIndex={-1} className={part}>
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
      actions: leaveButton,
    });
  }

  if (stage === "recap" && interview?.recap) {
    return frame({
      title: "Did I get this right?",
      description: "Your plan is made from this, so it's worth a careful look.",
      body: talk(
        <div ref={top} tabIndex={-1} className={`space-y-4 ${part}`}>
          <Recap
            recap={interview.recap}
            onChangeBasics={() => setShowBasics(true)}
            onAskAbout={(topic) => void act("more", { topic }, [...turns, said(askAbout(topic))])}
            dreamMode={interview.recap.companyMatters && !dreamModeOn ? dreamMode : undefined}
            onDreamMode={setDreamMode}
          />
          {correction !== null && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (correction.trim()) void act("correct", { text: correction }, [...turns, said(correction.trim())]);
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
          {backButton(turns.length)}
          <button type="button" className={plainButton} onClick={() => setCorrection("")} disabled={correction !== null}>
            Something&apos;s off
          </button>
          <button type="button" className={plainButton} onClick={() => void act("more", {}, [...turns, said(ASK_MORE)])}>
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
  const answered = changeAnswer(turns, turns.length - 1, answer);
  const submit = () => {
    if (hasAnswer(answer)) void act("answer", { answer }, answered);
  };
  return frame({
    title: "Planning your search",
    description: `Question ${number}${number <= 10 ? ", usually 6 to 10" : ""}. ${SAVED}`,
    body: talk(
      <div ref={top} tabIndex={-1} className={`space-y-4 ${part}`}>
        <SettingsCard>
          <QuestionCard key={number} question={question} answer={answer} onChange={setAnswer} onSubmit={submit} />
        </SettingsCard>
        {leave}
      </div>
    ),
    actions: (
      <>
        {backButton(turns.length)}
        <button
          type="button"
          className={quietButton}
          onClick={() => void act("finish", hasAnswer(answer) ? { answer } : {}, hasAnswer(answer) ? answered : withoutOpenQuestion(turns))}
        >
          Finish now
        </button>
        <button
          type="button"
          className={`${plainButton} ml-auto`}
          onClick={() => void act("answer", { answer: { skipped: true } }, changeAnswer(turns, turns.length - 1, { ...EMPTY_ANSWER, skipped: true }))}
        >
          No preference
        </button>
        <button type="button" className={primaryButton} disabled={!hasAnswer(answer)} onClick={submit}>
          Next
        </button>
      </>
    ),
  });
}
