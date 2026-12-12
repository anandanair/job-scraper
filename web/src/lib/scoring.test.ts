import { describe, expect, it } from "vitest";
import { computeTotalScore, finalizeJobScores, isBelowSalaryFloor } from "./scoring";

const resumeSubs = { hard_skills_score: 30, experience_score: 25, seniority_score: 10, culture_fit_score: 5 }; // 70
const goodDream = { dream_craft_score: 30, dream_workplace_score: 25, dream_seniority_score: 18, dream_culture_score: 15 }; // 88

describe("finalizeJobScores", () => {
  it("keeps a genuine dream score of 0 (regression: `|| resumeScore`)", () => {
    const r = finalizeJobScores({
      parsed: {
        resume_score: 70,
        dream_score: 0,
        score_breakdown: { ...resumeSubs, dream_craft_score: 0, dream_workplace_score: 0, dream_seniority_score: 0, dream_culture_score: 0 },
      },
      isDreamMode: true,
    });
    expect(r.dream_score).toBe(0);
    expect(r.total_score).toBe(35);
  });

  it("bounds an inflated top-level score by its rubric sum (prompt injection)", () => {
    const r = finalizeJobScores({ parsed: { resume_score: 100, score_breakdown: resumeSubs }, isDreamMode: false });
    expect(r.resume_score).toBe(70);
    expect(r.dream_score).toBeNull();
    expect(r.total_score).toBe(70);
  });

  it("clamps sub-scores to their rubric ranges", () => {
    const r = finalizeJobScores({
      parsed: { resume_score: 100, score_breakdown: { hard_skills_score: 400, experience_score: 35, seniority_score: 15, culture_fit_score: 10 } },
      isDreamMode: false,
    });
    expect(r.subscores.hard_skills_score).toBe(40);
    expect(r.resume_score).toBe(100);
  });

  it("falls back to the model score when the rubric is incomplete", () => {
    const r = finalizeJobScores({ parsed: { resume_score: "64", score_breakdown: {} }, isDreamMode: false });
    expect(r.resume_score).toBe(64);
  });

  it("caps seniority downgrades at 40 and adds the red flag", () => {
    const r = finalizeJobScores({
      parsed: { resume_score: 70, dream_score: 90, score_breakdown: { ...resumeSubs, ...goodDream, dream_seniority_score: 0 } },
      isDreamMode: true,
    });
    expect(r.dream_score).toBe(40);
    expect(r.added_red_flags.some((f) => f.startsWith("Career Downgrade"))).toBe(true);
  });

  it("enforces the salary floor in code when currencies match", () => {
    const r = finalizeJobScores({
      parsed: { resume_score: 70, dream_score: 88, score_breakdown: { ...resumeSubs, ...goodDream } },
      isDreamMode: true,
      salary: { salaryMax: 4000, salaryCurrency: "SGD", salaryPeriod: "month", floorMin: 80000, floorCurrency: "sgd", floorPeriod: "year" },
    });
    expect(r.dream_score).toBe(40);
    expect(r.added_red_flags.some((f) => f.startsWith("Below Salary Floor"))).toBe(true);
  });

  it("caps low-rated companies at 50", () => {
    const r = finalizeJobScores({
      parsed: { resume_score: 70, dream_score: 88, score_breakdown: { ...resumeSubs, ...goodDream } },
      isDreamMode: true,
      glassdoorRating: 2.6,
    });
    expect(r.dream_score).toBe(50);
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

describe("computeTotalScore", () => {
  it("uses the ATS score alone without a dream score", () => {
    expect(computeTotalScore(72, null)).toBe(72);
    expect(computeTotalScore(72, 40)).toBe(56);
  });
});
