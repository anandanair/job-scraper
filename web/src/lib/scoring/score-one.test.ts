import { describe, expect, it } from "vitest";
import { buildScoreUpdate, type JobEvaluation } from "./score-one";

const evaluation = {
  resume_score: 72,
  dream_score: null,
  total_score: 72,
  score_breakdown: { summary: "ok" },
} as unknown as JobEvaluation;

describe("buildScoreUpdate", () => {
  const now = new Date("2026-12-21T10:00:00Z");

  it("writes scores, scored_at and resets attempts when the columns exist", () => {
    expect(buildScoreUpdate(evaluation, { hasScoredAtColumn: true, attemptTracking: true }, now)).toEqual({
      resume_score: 72,
      dream_score: null,
      total_score: 72,
      score_breakdown: { summary: "ok" },
      resume_score_stage: "initial",
      scored_at: "2026-12-21T10:00:00.000Z",
      score_attempts: 0,
      last_score_error: null,
    });
  });

  it("leaves out columns older databases don't have", () => {
    const update = buildScoreUpdate(evaluation, { hasScoredAtColumn: false, attemptTracking: false }, now);
    expect(update).not.toHaveProperty("scored_at");
    expect(update).not.toHaveProperty("score_attempts");
  });
});
