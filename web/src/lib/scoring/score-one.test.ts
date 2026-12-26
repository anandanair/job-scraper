import { beforeEach, describe, expect, it, vi } from "vitest";
import { sanitizePlan } from "@/lib/plan/validate";
import { SorterError, type SorterAnswers, type SorterQuestions } from "@/lib/sorter";
import type { Resume } from "@/types";
import { buildScoreUpdate, evaluateScoreableJob, scoreTailoredResume, type JobEvaluation } from "./score-one";

const sorter = vi.hoisted(() => ({ id: "google", checkPosts: vi.fn(), sortTitles: vi.fn(), sortPlaces: vi.fn() }));
vi.mock("@/lib/sorter", async (original) => ({ ...(await original<object>()), loadSorter: () => sorter }));

const best = (questions: SorterQuestions): SorterAnswers =>
  Object.fromEntries(
    Object.entries(questions).map(([key, q]) => [key, q.kind === "choice" ? { kind: "choice", choice: key.startsWith("limit") ? "fine" : Object.keys(q.options)[0], odds: {} } : { kind: "scale", value: 1 }])
  );
const context = {
  dbSettings: {},
  resume: { name: "Mira Holt", skills: ["Wound care"], experience: [{ job_title: "Nurse", company: "St Mary" }] } as unknown as Resume,
  plan: sanitizePlan({ directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"] }], dealbreakers: ["Night shifts"], locations: [{ name: "Leeds", workModes: ["remote"] }] }),
  planVersion: 4,
};
const job = { job_id: "1", job_title: "Nurse", company: "Clinic", description: "Care" };

beforeEach(() => {
  sorter.checkPosts.mockReset().mockImplementation(async (_: string, posts: { id: string }[], questions: SorterQuestions) => ({
    done: new Map(posts.map((p) => [p.id, best(questions)])),
    failed: new Map(),
    stopped: null,
  }));
});

describe("scoring one job", () => {
  it("asks the sorter, without the person's name", async () => {
    expect(await evaluateScoreableJob(context, job)).toMatchObject({ verdict: "good", resume_score: 100, score_breakdown: { scored_by: "sorter", direction: "ward", plan_version: 4 } });
    expect(sorter.checkPosts.mock.calls[0][0]).not.toMatch(/Mira|Holt/);
  });

  it("asks only whether they can get it for a tailored resume", async () => {
    expect(await scoreTailoredResume(context, job)).toBe(100);
    expect(Object.keys(sorter.checkPosts.mock.calls[0][2])).toEqual(["skills", "experience", "level", "industry"]);
  });

  it("gives no score when the sorter can't answer", async () => {
    sorter.checkPosts.mockResolvedValue({ done: new Map(), failed: new Map(), stopped: new SorterError("daily_limit", "used up") });
    await expect(evaluateScoreableJob(context, job)).rejects.toThrow("used up");
  });
});

describe("buildScoreUpdate", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const evaluation = { verdict: "good", reason: null, resume_score: 72, dream_score: 70, total_score: 71, score_breakdown: { matched_skills: [], skill_gaps: [] } } as JobEvaluation;

  it("writes scores, scored_at and resets attempts when the columns exist", () => {
    expect(buildScoreUpdate(evaluation, { hasScoredAtColumn: true, attemptTracking: true }, now)).toEqual({
      resume_score: 72,
      dream_score: 70,
      total_score: 71,
      score_breakdown: { matched_skills: [], skill_gaps: [] },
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
