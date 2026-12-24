import { describe, expect, it } from "vitest";
import type { JobLikeCheck, ScoreBreakdown } from "@/types";
import { computeHeadline, finalizeJobScores, headlineAfterTailoring, isBelowSalaryFloor, likesScore } from "./scoring";

const resume = { hard_skills_score: 30, experience_score: 25, seniority_score: 10, culture_fit_score: 5 }; // 70
const want = { want_direction_score: 36, want_level_score: 14, want_setup_score: 14, want_company_score: 10 }; // 74, and 14 for no likes: 88
const main = { direction: "main" as const, breaksLimit: false, likes: [], companyChecked: true };
const like = (status: JobLikeCheck["status"], weight: JobLikeCheck["weight"] = "nice"): JobLikeCheck => ({ like: "x", weight, status, quote: null });

describe("finalizeJobScores", () => {
  it("averages both parts, from sub-scores only (a total the model states is ignored)", () => {
    const r = finalizeJobScores({ breakdown: { ...resume, ...want, resume_score: 100, total_score: 100 }, want: main });
    expect(r).toMatchObject({ resume_score: 70, dream_score: 88, total_score: 79 });
  });

  it("scores only the resume without a plan", () => {
    expect(finalizeJobScores({ breakdown: resume, want: null })).toMatchObject({ resume_score: 70, dream_score: null, total_score: 70 });
  });

  it("clamps sub-scores to their range", () => {
    const r = finalizeJobScores({ breakdown: { ...resume, hard_skills_score: 400, seniority_score: -3 }, want: null });
    expect(r?.subscores).toMatchObject({ hard_skills_score: 40, seniority_score: 0 });
  });

  it("gives no score when part of the rubric is missing", () => {
    expect(finalizeJobScores({ breakdown: { ...resume, experience_score: "n/a" }, want: null })).toBeNull();
    expect(finalizeJobScores({ breakdown: { ...resume, ...want, want_level_score: undefined }, want: main })).toBeNull();
  });

  it("keeps the company neutral when it wasn't looked up, whatever the model says", () => {
    const r = finalizeJobScores({ breakdown: { ...resume, ...want }, want: { ...main, companyChecked: false } });
    expect(r?.dream_score).toBe(85);
  });

  it("takes 10 off for work that is fine for now, and never goes below 0", () => {
    expect(finalizeJobScores({ breakdown: { ...resume, ...want }, want: { ...main, direction: "fine" } })?.dream_score).toBe(78);
    const none = { want_direction_score: 0, want_level_score: 0, want_setup_score: 0, want_company_score: 5 };
    expect(finalizeJobScores({ breakdown: { ...resume, ...none }, want: { ...main, direction: "fine", likes: [like("no")] } })?.dream_score).toBe(0);
  });

  it("limits the direction points of a job that fits no direction", () => {
    const r = finalizeJobScores({ breakdown: { ...resume, ...want }, want: { ...main, direction: null } });
    expect(r?.subscores.want_direction_score).toBe(10);
  });
});

describe("likesScore", () => {
  it("is neutral without likes or when nothing is mentioned", () => {
    expect(likesScore([])).toBe(14);
    expect(likesScore([like("unknown"), like("unknown", "important")])).toBe(14);
  });
  it("counts important ones double", () => {
    expect(likesScore([like("yes"), like("yes", "important")])).toBe(20);
    expect(likesScore([like("no"), like("no", "important")])).toBe(0);
    expect(likesScore([like("yes", "important"), like("no")])).toBe(13);
    expect(likesScore([like("no", "important"), like("yes")])).toBe(7);
  });
  it("is worked out in code, whatever the model says", () => {
    const breakdown = { ...resume, ...want, want_likes_score: 20 };
    expect(finalizeJobScores({ breakdown, want: { ...main, likes: [like("no")] } })).toMatchObject({ dream_score: 74, subscores: { want_likes_score: 0 } });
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
