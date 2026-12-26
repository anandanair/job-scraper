import { describe, expect, it } from "vitest";
import { sanitizePlan } from "@/lib/plan/validate";
import { RESUME_SUBSCORE_MAX, SORTER_WANT_MAX } from "@/lib/scoring";
import { postQuestions } from "@/lib/sorter/questions";
import type { SorterAnswers } from "@/lib/sorter/types";
import { CUT_OFFS, scoreFromAnswers, type PostedPay } from "./from-answers";

const plan = sanitizePlan({
  directions: [
    { id: "ward", name: "Ward nurse", terms: ["nurse"] },
    { id: "clinic", name: "Clinic", priority: "fine", terms: ["clinic"] },
  ],
  locations: [{ name: "Leeds, United Kingdom", workModes: ["onsite"] }],
  salaryFloor: { amount: 3000, currency: "GBP", period: "month" },
  dealbreakers: ["Night shifts"],
  likes: [
    { text: "Free parking", weight: "important" },
    { text: "Training", weight: "nice" },
  ],
});

const pick = (choice: string) => ({ kind: "choice", choice, odds: {} }) as const;
const scale = (value: number) => ({ kind: "scale", value }) as const;
const answers = (level: number, more: SorterAnswers = {}): SorterAnswers => ({
  ...Object.fromEntries(["skills", "experience", "level", "industry", "work", "level_wanted"].map((key) => [key, scale(level)])),
  kind: pick("D1"),
  setup: pick("onsite"),
  like_1: pick("yes"),
  like_2: pick("yes"),
  limit_L1: pick("fine"),
  ...more,
});
const score = (given: SorterAnswers, job: PostedPay = {}) => scoreFromAnswers(plan, given, job, { sorter: "main", planVersion: 3 });

describe("the score from the sorter's answers", () => {
  it("covers every question that is asked, with parts that add up to 100", () => {
    expect(Object.keys(answers(1)).sort()).toEqual(Object.keys(postQuestions(plan)).sort());
    for (const parts of [RESUME_SUBSCORE_MAX, SORTER_WANT_MAX]) expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(100);
    expect(score(answers(1))).toMatchObject({ resume_score: 100, dream_score: 100, total_score: 100, verdict: "good", reason: null });
    const nothing = answers(0, { setup: pick("remote"), like_1: pick("no"), like_2: pick("no") });
    expect(score(nothing)).toMatchObject({ resume_score: 0, dream_score: 0, total_score: 0, verdict: "no", reason: expect.any(String) });
  });

  it("gives the result that was checked on the user's marks", () => {
    const given = answers(0.5, { skills: scale(0.75), work: scale(1), setup: pick("unstated"), like_1: pick("unstated"), like_2: pick("no") });
    // Can get it: 30 + 17.5 + 7.5 + 5. Wants it: 44 + 8.5 + 11.39 + 10.27.
    expect(score(given)).toMatchObject({ resume_score: 60, dream_score: 74, total_score: 67, verdict: "maybe" });
    expect(CUT_OFFS).toEqual({ main: { good: 70, maybe: 60 }, google: { good: 65, maybe: 56 } });
    expect(scoreFromAnswers(plan, given, {}, { sorter: "google", planVersion: 3 }).verdict).toBe("good");
  });

  it("needs every answer", () => {
    for (const key of Object.keys(answers(1))) {
      const rest = answers(1);
      delete rest[key];
      expect(() => score(rest), key).toThrow(key);
    }
  });

  it("counts work that is fine for now a little lower, and other work much lower", () => {
    expect(score(answers(1, { kind: pick("D2") }))).toMatchObject({ dream_score: 90, score_breakdown: { direction: "clinic", direction_priority: "fine" } });
    const other = score(answers(1, { kind: pick("other") }));
    expect(other).toMatchObject({ dream_score: 67, score_breakdown: { direction: null, want_direction_score: 11 } });
  });

  it("is at most a maybe when it may break a limit or pays too little, with its real score", () => {
    expect(score(answers(1, { limit_L1: pick("breaks") }))).toMatchObject({ verdict: "maybe", total_score: 100, reason: "May break: Night shifts" });
    const pay = (max: number) => ({ salary_max: max, salary_currency: "GBP", salary_period: "month" });
    expect(score(answers(1), pay(2000))).toMatchObject({ verdict: "maybe", reason: "Pays less than you want" });
    expect(score(answers(1), pay(4000))).toMatchObject({ verdict: "good" });
    expect(score(answers(0, { limit_L1: pick("breaks") }))).toMatchObject({ verdict: "no", reason: "May break: Night shifts" });
    const unclear = score(answers(1, { limit_L1: pick("unclear") }));
    expect(unclear).toMatchObject({ verdict: "good", score_breakdown: { limits: [{ limit: "Night shifts", status: "unclear", quote: null }] } });
  });

  it("says what a maybe is missing", () => {
    expect(score(answers(0.9, { skills: scale(0.25), experience: scale(0.4), setup: pick("unstated"), like_1: pick("unstated") }))).toMatchObject({
      verdict: "maybe",
      reason: "You have only part of the skills it asks for",
    });
  });
});
