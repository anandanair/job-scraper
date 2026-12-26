import { describe, expect, it } from "vitest";
import type { InterviewTurn } from "./interview/types";
import { preparePlan } from "./prepare";
import { isResumeCheck, nextChangeStep } from "./propose";
import { sanitizePlan } from "./validate";

const plan = preparePlan(sanitizePlan({
  brief: "You want ward work.",
  directions: [{ id: "nurse", name: "Nurse", terms: ["ward nurse"] }],
  locations: [{ name: "Leeds", geoId: "123", workModes: ["onsite"] }],
}));
const said = (text: string): InterviewTurn => ({ question: null, answer: { choices: [], text, skipped: false } });
const asked = (text: string): InterviewTurn => ({
  question: { reaction: "", text, help: "", multiple: false, options: [] },
  answer: { choices: [], text: "Yes", skipped: false },
});
const question = (text: string) => ({ type: "question", question: { reaction: "", text, help: "", multiple: false, options: ["Yes", "No"] }, edits: [], brief: "" });
const change = { type: "change", question: {}, edits: [{ op: "add_terms", direction: "nurse", terms: ["clinic nurse"] }], brief: "You want ward or clinic work." };

/** Answers with each item in turn and keeps the prompts. */
const ai = (...answers: object[]) => {
  const prompts: string[] = [];
  return { prompts, llm: async ({ prompt }: { prompt: string }) => (prompts.push(prompt), JSON.stringify(answers[Math.min(prompts.length, answers.length) - 1])) };
};

describe("nextChangeStep", () => {
  it("changes the brief and the details together", async () => {
    const step = await nextChangeStep({ plan, resume: null, turns: [said("Also clinics")] }, ai(change).llm);
    expect(step).toEqual({ plan: { ...plan, brief: change.brief, directions: [{ ...plan.directions[0], terms: ["ward nurse", "clinic nurse"] }] } });
  });

  it("may ask first, but three times at most", async () => {
    const turns = [said("Something calmer")];
    expect(await nextChangeStep({ plan, resume: null, turns }, ai(question("Fewer patients?")).llm)).toMatchObject({ question: { reaction: "", text: "Fewer patients?" } });
    const more = [...turns, asked("A?"), asked("B?"), asked("C?")];
    const { llm, prompts } = ai(change);
    expect(await nextChangeStep({ plan, resume: null, turns: more }, llm)).toHaveProperty("plan");
    expect(prompts[0]).not.toContain("ask one question");
    await expect(nextChangeStep({ plan, resume: null, turns: more }, ai(question("D?")).llm)).rejects.toThrow(/read/);
  });

  it("suggests something when the AI repeats its question", async () => {
    const { llm, prompts } = ai(question("fewer patients"), change);
    expect(await nextChangeStep({ plan, resume: null, turns: [said("Calmer"), asked("Fewer patients?")] }, llm)).toHaveProperty("plan");
    expect(prompts).toHaveLength(2);
  });

  it("says when nothing has to change, and rejects an unreadable answer", async () => {
    const input = { plan, resume: null, turns: [said("")] };
    expect(isResumeCheck(input.turns)).toBe(true);
    expect(isResumeCheck([said("Also clinics")])).toBe(false);
    expect(await nextChangeStep(input, ai({ ...change, edits: [], brief: "" }).llm)).toEqual({ unchanged: true });
    await expect(nextChangeStep(input, async () => "no")).rejects.toThrow(/read/);
  });
});
