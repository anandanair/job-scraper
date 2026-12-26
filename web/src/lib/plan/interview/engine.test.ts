import { describe, expect, it } from "vitest";
import { allowedStep, canChangeAnswer, isBacked, isRepeated, MAX_QUESTIONS, sameAnswer, sanitizeAnswer, sanitizeQuestion, transcript } from "./engine";
import { nextInterviewStep } from "./prompt";
import type { InterviewTurn } from "./types";
import { basicsFromPlan } from "./types";
import { emptyPlan } from "../types";

const q = (text: string, options = ["Yes", "No"], multiple = false) => ({ reaction: "", text, help: "", multiple, options });
const turn = (text: string, answer = "Sure"): InterviewTurn => ({ question: q(text), answer: { choices: [], text: answer, skipped: !answer } });
const note = (text: string): InterviewTurn => ({ question: null, answer: { choices: [], text, skipped: false } });
const sampleRecap = { brief: "You want calm work.", missing: [], clashes: [], companyMatters: false };
const many = (n: number) => Array.from({ length: n }, (_, i) => turn(`Question ${i}?`));

describe("questions and answers", () => {
  it("leaves out options the screen already has", () => {
    expect(sanitizeQuestion(q("Which?", ["A", "No preference", "B", "Something else", "a"]))?.options).toEqual(["A", "B"]);
    expect(sanitizeQuestion(q("Which?", ["A", "Other"]))?.options).toEqual([]);
    expect(sanitizeQuestion({ options: ["A", "B"] })).toBeNull();
  });

  it("accepts only offered options, and one of them unless more are allowed", () => {
    expect(sanitizeAnswer({ choices: ["No", "Yes", "Maybe"] }, q("?")).choices).toEqual(["No"]);
    expect(sanitizeAnswer({ choices: ["No", "Yes", "Maybe"] }, q("?", ["Yes", "No"], true)).choices).toEqual(["No", "Yes"]);
    expect(sanitizeAnswer({ choices: ["Maybe"], text: " " }, q("?"))).toEqual({ choices: [], text: "", skipped: true });
    expect(sanitizeAnswer({ choices: ["Yes"], text: "x", skipped: true }, q("?"))).toEqual({ choices: [], text: "", skipped: true });
  });

  it("knows which answers something can come from", () => {
    const turns = [turn("A?"), turn("B?", ""), note("Also this"), { question: q("C?"), answer: null }];
    expect([1, 2, 3, 4, 5, 0, -1, "1", 1.5, undefined].map((n) => isBacked(n, turns))).toEqual([true, false, true, ...Array(7).fill(false)]);
    expect(transcript(turns)).toContain("(no preference)");
  });
});

describe("changing an answer", () => {
  it("compares what was said, not the order it was picked in", () => {
    const a = { choices: ["Yes", "No"], text: "", skipped: false };
    expect(sameAnswer(a, { ...a, choices: ["No", "Yes"] })).toBe(true);
    expect(sameAnswer(a, { ...a, choices: ["Yes"] })).toBe(false);
    expect(sameAnswer(a, { ...a, text: "Mostly" })).toBe(false);
  });

  it("allows any answered question, but in a change only those since the last request", () => {
    const turns = [note("Faster"), turn("A?"), note("Not quite"), turn("B?"), { question: q("C?"), answer: null }];
    const allowed = (kind: "full" | "change", recap: typeof sampleRecap | null = null) => turns.map((_, i) => canChangeAnswer({ kind, turns, recap }, i));
    expect(allowed("full", sampleRecap)).toEqual([false, true, false, true, false]);
    expect(allowed("change")).toEqual([false, false, false, true, false]);
    expect(allowed("change", sampleRecap)).toEqual(Array(5).fill(false));
    expect(canChangeAnswer({ kind: "full", turns, recap: null }, 9)).toBe(false);
  });
});

describe("when the interview stops", () => {
  it("sums up after the most questions, counted again when the user asks for more", () => {
    expect(allowedStep(many(MAX_QUESTIONS - 1), "any")).toBe("any");
    expect(allowedStep(many(MAX_QUESTIONS), "any")).toBe("recap");
    expect(allowedStep([...many(MAX_QUESTIONS), note("Please ask me more.")], "question")).toBe("question");
  });

  it("sees a repeated question through its wording", () => {
    expect(isRepeated(q("remote OR office"), [turn("Remote or office?")])).toBe(true);
    expect(isRepeated(q("Remote?"), [turn("Remote or office?")])).toBe(false);
  });

  const input = (turns: InterviewTurn[]) => ({ resume: null, basics: basicsFromPlan(emptyPlan()), turns, current: emptyPlan() });
  const recap = { brief: "You want calm work.", missing: ["Level"], clashes: [], companyMatters: false };

  it("sums up instead of repeating a question", async () => {
    let calls = 0;
    const llm = async () => JSON.stringify(calls++ ? { type: "recap", recap } : { type: "question", question: q("Question 0?") });
    expect(await nextInterviewStep(input(many(1)), "any", llm)).toEqual({ recap });
    expect(calls).toBe(2);
  });

  it("ignores a question where a recap was due", async () => {
    const llm = async () => JSON.stringify({ type: "question", question: q("One more?"), recap });
    expect(await nextInterviewStep(input([]), "recap", llm)).toEqual({ recap });
    await expect(nextInterviewStep(input([]), "recap", async () => "{}")).rejects.toThrow(/read/);
  });
});
