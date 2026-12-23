import { describe, expect, it, vi } from "vitest";
import type { ScrapedJob } from "@/lib/scraper/types";
import type { JobEvaluation } from "@/lib/scoring/score-one";
import type { SightingEntry } from "./recorder";
import { pickSpotCheck, runSpotCheck, type SpotCheckDeps } from "./spot-check";

const entry = (listingId: string, skipReason: SightingEntry["skipReason"], source = "linkedin"): SightingEntry => ({
  listingId,
  source,
  query: "dev",
  title: `Job ${listingId}`,
  company: "Acme",
  location: null,
  url: `https://example.com/${listingId}`,
  stage: "skipped",
  skipReason,
  skipDetail: null,
  matchedJobId: null,
  triageScore: null,
});

/** Deterministic "random": always the first slot, so order = input order. */
const first = () => 0.999;

describe("pickSpotCheck", () => {
  it("spreads picks across reasons before taking a second from any", () => {
    const skips = [
      ...["a1", "a2", "a3", "a4"].map((id) => entry(id, "low_title_match")),
      entry("b1", "seniority"),
      entry("c1", "ai_title_no"),
    ];
    const picks = pickSpotCheck(skips, 4, first);
    const reasons = picks.map((p) => p.skipReason);
    expect(new Set(reasons.slice(0, 3))).toEqual(new Set(["low_title_match", "seniority", "ai_title_no"]));
    expect(picks).toHaveLength(4);
  });

  it("never picks not-judged skips or excluded sources", () => {
    const skips = [entry("x", "daily_cap"), entry("y", "read_failed"), entry("z", "seniority", "linkedin"), entry("w", "non_tech", "remote_ok")];
    const picks = pickSpotCheck(skips, 5, Math.random, (e) => e.source === "linkedin");
    expect(picks.map((p) => p.listingId)).toEqual(["w"]);
  });
});

const posting = (id: string): ScrapedJob => ({
  job_id: id,
  job_title: `Job ${id}`,
  company: "Acme",
  level: null,
  location: "Singapore",
  description: "Build things",
  provider: "linkedin",
});
const evaluation = (total: number) => ({ total_score: total, resume_score: total, dream_score: null, score_breakdown: {} }) as unknown as JobEvaluation;

describe("runSpotCheck", () => {
  it("records every score and saves only good matches", async () => {
    const scores: Record<string, number> = { a: 72, b: 30 };
    const deps: SpotCheckDeps = {
      readPosting: vi.fn(async (e) => (e.listingId === "c" ? null : posting(e.listingId))),
      evaluate: vi.fn(async (job) => evaluation(scores[job.job_id])),
      recordCheck: vi.fn(async () => {}),
      saveRescue: vi.fn(async () => true),
    };
    const result = await runSpotCheck([entry("a", "seniority"), entry("b", "low_title_match"), entry("c", "seniority")], deps);
    expect(result).toMatchObject({ checked: 2, rescued: 1, unreadable: 1, failed: 0 });
    expect(result.by_reason).toEqual({ seniority: { checked: 1, rescued: 1 }, low_title_match: { checked: 1, rescued: 0 } });
    expect(result.rescued_jobs[0]).toMatchObject({ job_id: "a", score: 72, reason: "seniority" });
    expect(deps.recordCheck).toHaveBeenCalledTimes(2);
    expect(deps.saveRescue).toHaveBeenCalledTimes(1);
  });

  it("stops after two AI failures in a row", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const evaluate = vi.fn().mockRejectedValue(new Error("401"));
    const deps: SpotCheckDeps = {
      readPosting: async (e) => posting(e.listingId),
      evaluate,
      recordCheck: async () => {},
      saveRescue: async () => true,
    };
    const result = await runSpotCheck(["a", "b", "c", "d"].map((id) => entry(id, "seniority")), deps);
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ checked: 0, failed: 2 });
  });
});
