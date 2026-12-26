"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import type { InterviewAnswer, InterviewQuestion } from "@/lib/plan/interview/types";
import { PLAN_LIMITS } from "@/lib/plan/types";
import { FieldLabel, planInput } from "../fields";

export const EMPTY_ANSWER: InterviewAnswer = { choices: [], text: "", skipped: false };

export const hasAnswer = (a: InterviewAnswer): boolean => a.choices.length > 0 || a.text.trim().length > 0;

/** One question of the AI: options to pick, and always room for the user's own answer. */
export function QuestionCard({
  question,
  answer,
  onChange,
  onSubmit,
}: {
  question: InterviewQuestion;
  answer: InterviewAnswer;
  onChange: (answer: InterviewAnswer) => void;
  /** Ctrl or Cmd + Enter in the text field. */
  onSubmit: () => void;
}) {
  const id = useId();
  const { options, multiple } = question;
  const toggle = (option: string) => {
    const on = answer.choices.includes(option);
    const choices = multiple ? (on ? answer.choices.filter((c) => c !== option) : [...answer.choices, option]) : on ? [] : [option];
    onChange({ ...answer, choices, skipped: false });
  };

  return (
    <div className="space-y-4">
      <div>
        {question.reaction && <p className="mb-3 text-sm leading-relaxed text-foreground-secondary">{question.reaction}</p>}
        <h3 id={`${id}-q`} className="text-lg font-bold leading-snug tracking-tight text-foreground">
          {question.text}
        </h3>
        {(question.help || multiple) && (
          <p className="mt-1 text-sm text-muted-foreground">{[question.help, multiple && "Choose all that fit."].filter(Boolean).join(" ")}</p>
        )}
      </div>
      {options.length > 0 && (
        <div role="group" aria-labelledby={`${id}-q`} className="space-y-2">
          {options.map((o) => {
            const on = answer.choices.includes(o);
            return (
              <button
                key={o}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(o)}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                  on ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-border bg-card text-foreground hover:bg-muted/60"
                }`}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center border ${multiple ? "rounded-md" : "rounded-full"} ${
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong"
                  }`}
                >
                  {on && <Check className="size-3.5" aria-hidden />}
                </span>
                <span className="min-w-0 break-words">{o}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="space-y-2">
        <FieldLabel htmlFor={id}>{options.length > 0 ? "Something else, or more to add" : "Your answer"}</FieldLabel>
        <textarea
          id={id}
          rows={2}
          value={answer.text}
          maxLength={PLAN_LIMITS.request}
          onChange={(e) => onChange({ ...answer, text: e.target.value, skipped: false })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="In your own words"
          className={`${planInput} resize-y py-2.5`}
        />
      </div>
    </div>
  );
}
