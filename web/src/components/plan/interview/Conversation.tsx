"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { payText } from "@/lib/plan/diff";
import type { InterviewAnswer, InterviewTurn, PlanBasics } from "@/lib/plan/interview/types";
import { JOB_TYPE_LABELS, WORK_MODE_LABELS } from "@/lib/plan/labels";

const answerText = (a: InterviewAnswer): string => (a.skipped ? "No preference" : [...a.choices, a.text].filter(Boolean).join(" · "));

export const basicsSummary = (b: PlanBasics): string =>
  [
    b.place?.name,
    b.workModes.map((m) => WORK_MODE_LABELS[m]).join(" or "),
    b.jobTypes.map((t) => JOB_TYPE_LABELS[t]).join(" or "),
    b.salaryFloor && `From ${payText(b.salaryFloor)}`,
    b.workAuthorization,
    b.languages.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");

function Row({ label, text, onChange }: { label: string; text: string; onChange?: () => void }) {
  const look = "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-muted/60 px-3.5 py-2.5 text-left text-sm font-medium text-foreground";
  const words = <span className="min-w-0 whitespace-pre-line break-words">{text}</span>;
  return (
    <li className="space-y-1.5">
      <p className="px-1 text-sm text-muted-foreground">{label}</p>
      {onChange ? (
        <button
          type="button"
          onClick={onChange}
          className={`${look} group cursor-pointer transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40`}
        >
          {words}
          <Pencil className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />
          <span className="sr-only">Change this answer</span>
        </button>
      ) : (
        <p className={look}>{words}</p>
      )}
    </li>
  );
}

/** What was said so far, as short rows. An answer that can still be changed is a button. */
export function Conversation({
  basics,
  onChangeBasics,
  turns,
  canChange,
  onChange,
  editing,
  editor,
}: {
  /** The facts from before the questions, as the first row. */
  basics?: PlanBasics;
  onChangeBasics?: () => void;
  turns: InterviewTurn[];
  canChange: (at: number) => boolean;
  onChange: (at: number) => void;
  /** The answer being changed. The editor takes its place. */
  editing: number | null;
  editor: ReactNode;
}) {
  return (
    <ol className="space-y-4">
      {basics && <Row label="The basics" text={basicsSummary(basics)} onChange={onChangeBasics} />}
      {turns.map((t, at) => {
        if (at === editing) return <li key={at}>{editor}</li>;
        if (!t.answer) return null;
        return (
          <Row
            key={at}
            label={t.question?.text ?? "You said"}
            text={answerText(t.answer) || "Check my plan against my new resume."}
            onChange={canChange(at) ? () => onChange(at) : undefined}
          />
        );
      })}
    </ol>
  );
}

const STEP_MS = 3500;

/** The AI is working on what comes next. The lines follow each other and stop at the last one. */
export function Thinking({ lines }: { lines: string[] }) {
  const [step, setStep] = useState(0);
  const all = [...lines, "This one takes a little longer…"];
  const last = all.length - 1;
  useEffect(() => {
    if (step >= last) return;
    // The last line only shows when it really does take longer.
    const timer = setTimeout(() => setStep(step + 1), step === last - 1 ? STEP_MS * 3 : STEP_MS);
    return () => clearTimeout(timer);
  }, [step, last]);
  return (
    <div role="status" className="inline-flex max-w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground shadow-xs">
      <span className="flex shrink-0 items-center gap-1" aria-hidden>
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-1.5 rounded-full bg-primary motion-safe:animate-bounce" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
      <span className="min-w-0">{all[step]}</span>
    </div>
  );
}

const PICKING = "Picking the next question…";
/** What the AI does after each step, for `Thinking`. */
export const THINKING: Record<string, string[]> = {
  start: ["Reading your resume…", "Picking the first question…"],
  next: [PICKING],
  answer: ["Reading your answer…", "Comparing it with your resume…", PICKING],
  change: ["Reading your new answer…", "Comparing it with your resume…", PICKING],
  more: [PICKING],
  finish: ["Summing up what you said…"],
  correct: ["Summing up again…"],
  basics: ["Summing up again…"],
};
