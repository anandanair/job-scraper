"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { changeAnswer, sameAnswer, sanitizeAnswer } from "@/lib/plan/interview/engine";
import type { InterviewAnswer, InterviewTurn } from "@/lib/plan/interview/types";
import { hasAnswer } from "./QuestionCard";

/** Changing an answer that was already sent. An unchanged one costs nothing: it just closes. */
export function useAnswerEdit(turns: InterviewTurn[]) {
  const confirm = useConfirm();
  const [edit, setEdit] = useState<{ at: number; answer: InterviewAnswer } | null>(null);
  const turn = edit ? turns[edit.at] : undefined;

  /** What to send, or null when there is nothing to send. Asks first when later answers would go. */
  const finish = async (raw: InterviewAnswer): Promise<{ at: number; answer: InterviewAnswer; turns: InterviewTurn[] } | null> => {
    if (!edit || !turn?.answer) return null;
    const answer = sanitizeAnswer(raw, turn.question);
    if (sameAnswer(turn.answer, answer)) {
      setEdit(null);
      return null;
    }
    const later = turns.slice(edit.at + 1).filter((t) => t.answer).length;
    const ok =
      later === 0 ||
      (await confirm({
        title: "Change this answer?",
        description: `What came after it was based on your old answer. ${later === 1 ? "The later answer goes away" : `The ${later} later answers go away`}, and the AI asks on from here.`,
        confirmLabel: "Change it",
        cancelLabel: "Go back",
      }));
    return ok ? { at: edit.at, answer, turns: changeAnswer(turns, edit.at, answer) } : null;
  };

  return {
    at: edit?.at ?? null,
    question: turn?.question ?? null,
    answer: edit?.answer ?? null,
    /** "No preference" is an answer too, so an unchanged one can be sent on. */
    ready: edit !== null && (edit.answer.skipped || hasAnswer(edit.answer)),
    open: (at: number) => {
      const answer = turns[at]?.answer;
      if (answer) setEdit({ at, answer });
    },
    set: (answer: InterviewAnswer) => setEdit((e) => e && { ...e, answer }),
    close: () => setEdit(null),
    finish,
  };
}
