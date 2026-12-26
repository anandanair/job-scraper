import { describe, expect, it } from "vitest";
import type { JobLikeCheck, ScoreBreakdown } from "@/types";
import { computeHeadline, headlineAfterTailoring, isBelowSalaryFloor, likeShare } from "./scoring";

const like = (status: JobLikeCheck["status"], weight: JobLikeCheck["weight"] = "nice"): JobLikeCheck => ({ like: "x", weight, status, quote: null });

describe("likeShare", () => {
  it("is neutral without likes or when nothing is mentioned", () => {
    expect(likeShare([])).toBe(0.7);
    expect(likeShare([like("unknown"), like("unknown", "important")])).toBeCloseTo(0.7);
  });
  it("counts important ones double", () => {
    expect(likeShare([like("yes"), like("yes", "important")])).toBe(1);
    expect(likeShare([like("no"), like("no", "important")])).toBe(0);
    expect(likeShare([like("yes", "important"), like("no")])).toBeCloseTo(2 / 3);
    expect(likeShare([like("no", "important"), like("yes")])).toBeCloseTo(1 / 3);
  });
});

describe("computeHeadline", () => {
  it("is a good match only when both parts reach 40 and no limit is broken", () => {
    expect(computeHeadline(90, 40, false)).toBe(65);
    expect(computeHeadline(90, 39, false)).toBe(49);
    expect(computeHeadline(39, 90, false)).toBe(49);
    expect(computeHeadline(90, 90, true)).toBe(49);
    expect(computeHeadline(30, 20, true)).toBe(25);
  });
  it("is the resume score for jobs scored before plans", () => {
    expect(computeHeadline(38, null, false)).toBe(38);
    expect(computeHeadline(72, undefined, false)).toBe(72);
  });
});

describe("headlineAfterTailoring", () => {
  const breakdown = (limits: ScoreBreakdown["limits"]): ScoreBreakdown => ({ matched_skills: [], skill_gaps: [], limits });

  it("keeps the stored want score and broken limits", () => {
    expect(headlineAfterTailoring(90, { resume_score: 60, dream_score: 70, total_score: 65, score_breakdown: breakdown([]) })).toBe(80);
    const broken = breakdown([{ limit: "No nights", status: "broken", quote: "Night shifts only" }]);
    expect(headlineAfterTailoring(90, { resume_score: 60, dream_score: 70, total_score: 49, score_breakdown: broken })).toBe(49);
    const unclear = breakdown([{ limit: "No nights", status: "unclear", quote: null }]);
    expect(headlineAfterTailoring(90, { resume_score: 60, dream_score: 70, total_score: 65, score_breakdown: unclear })).toBe(80);
  });

  it("isn't held down for a job from the sorter: the user put it on the list", () => {
    const sorted = { ...breakdown([{ limit: "No nights", status: "broken" as const, quote: null }]), scored_by: "sorter" as const };
    expect(headlineAfterTailoring(90, { resume_score: 60, dream_score: 70, total_score: 65, score_breakdown: sorted })).toBe(80);
  });

  it("keeps the old rule for jobs scored before plans", () => {
    expect(headlineAfterTailoring(80, { resume_score: 60, dream_score: null, total_score: 60 })).toBe(80);
    expect(headlineAfterTailoring(80, { resume_score: 60, dream_score: 30, total_score: 45 })).toBe(55);
    expect(headlineAfterTailoring(80, { resume_score: 60, dream_score: 30, total_score: 60 })).toBe(80);
  });
});

describe("isBelowSalaryFloor", () => {
  it("is neutral when pay is undisclosed or currencies differ", () => {
    expect(isBelowSalaryFloor({ floorMin: 5000, floorCurrency: "SGD" })).toBe(false);
    expect(isBelowSalaryFloor({ salaryMax: 3000, salaryCurrency: "USD", floorMin: 5000, floorCurrency: "SGD" })).toBe(false);
  });

  it("normalises periods", () => {
    expect(isBelowSalaryFloor({ salaryMax: 120000, salaryCurrency: "USD", salaryPeriod: "year", floorMin: 9000, floorCurrency: "USD", floorPeriod: "month" })).toBe(false);
    expect(isBelowSalaryFloor({ salaryMax: 90000, salaryCurrency: "USD", salaryPeriod: "year", floorMin: 9000, floorCurrency: "USD", floorPeriod: "month" })).toBe(true);
  });
});
