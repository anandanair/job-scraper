"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Interview, InterviewAnswer } from "@/lib/plan/interview/types";
import { EMPTY_ANSWER, hasAnswer } from "./QuestionCard";

const KEY = "shortlisted-plan-answer";
const listeners = new Set<() => void>();
/** What is kept, as saved. Undefined until it's read, and all there is when storage is off. */
let kept: string | null | undefined;

function read(): string | null {
  if (kept === undefined) {
    try {
      kept = localStorage.getItem(KEY);
    } catch {
      kept = null;
    }
  }
  return kept;
}

function write(next: string | null) {
  kept = next;
  try {
    if (next === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // Storage is off or full: it lasts until the page closes.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function parse(raw: string | null, question: string): InterviewAnswer {
  if (!raw || !question) return EMPTY_ANSWER;
  try {
    const { at, choices, text } = JSON.parse(raw);
    if (at !== question || !Array.isArray(choices) || typeof text !== "string") return EMPTY_ANSWER;
    return { choices: choices.filter((c) => typeof c === "string"), text, skipped: false };
  } catch {
    return EMPTY_ANSWER;
  }
}

/** The answer to the open question that isn't sent yet. It's kept in this browser, so leaving loses nothing. */
export function useAnswerDraft(interview: Interview | null): [InterviewAnswer, (answer: InterviewAnswer) => void] {
  const turn = interview?.turns.at(-1);
  const at = interview && turn?.question && !turn.answer ? `${interview.id}:${interview.turns.length}:${turn.question.text}` : "";
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const answer = useMemo(() => parse(raw, at), [raw, at]);
  const setAnswer = useCallback(
    (next: InterviewAnswer) => write(at && hasAnswer(next) ? JSON.stringify({ at, choices: next.choices, text: next.text }) : null),
    [at]
  );
  return [answer, setAnswer];
}
