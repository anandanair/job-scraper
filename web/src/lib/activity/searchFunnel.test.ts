import { describe, expect, it } from "vitest";
import { buildRunReport } from "./runReport";
import { readRunFunnelScores, readSearchFunnel } from "./searchFunnel";

const funnel = {
  totals: { seen: 12, saved: 2, known: 3, skipped: 6, remembered: 1 },
  sources: {
    remote_ok: { seen: 2, saved: 0, known: 0, skipped: 2, remembered: 0, reasons: { non_tech: { count: 2, examples: ["Nurse"] } }, queries: {} },
    linkedin: {
      seen: 10,
      saved: 2,
      known: 3,
      skipped: 4,
      remembered: 1,
      reasons: { seniority: { count: 1, examples: ["Intern"] }, low_title_match: { count: 3, examples: [] }, bogus: { count: 9 } },
      queries: {},
    },
  },
};

describe("readSearchFunnel", () => {
  it("orders sources by listings seen and reasons by count, with labels", () => {
    const view = readSearchFunnel(funnel)!;
    expect(view.sources.map((s) => s.label)).toEqual(["LinkedIn", "RemoteOK"]);
    expect(view.sources[0].reasons.map((r) => r.code)).toEqual(["low_title_match", "seniority"]);
    expect(view.sources[0].reasons[1]).toMatchObject({ label: "Wrong seniority", examples: ["Intern"] });
    expect(view.totals.remembered).toBe(1);
  });

  it("returns null for runs without a funnel", () => {
    expect(readSearchFunnel(undefined)).toBeNull();
    expect(readSearchFunnel({ sources: {} })).toBeNull();
  });

  it("reads per-source scores defensively", () => {
    expect(readRunFunnelScores({ sources: [{ source: "linkedin", scored: 3, good: 1 }] })).toEqual([
      { source: "linkedin", scored: 3, good: 1, great: 0, checked: 0, rescued: 0 },
    ]);
    expect(readRunFunnelScores(null)).toEqual([]);
  });
});

describe("buildRunReport searchFunnel", () => {
  const base = {
    id: "r1",
    status: "success",
    started_at: "2026-12-21T00:00:00Z",
    completed_at: "2026-12-21T00:05:00Z",
    metrics: { jobs_saved: 2, funnel },
  };
  it("is set for scrape runs and left out for other tasks", () => {
    expect(buildRunReport({ ...base, workflow_id: "scrape_jobs" }, Date.now())!.searchFunnel?.totals.seen).toBe(12);
    expect(buildRunReport({ ...base, workflow_id: "score_jobs" }, Date.now())!.searchFunnel).toBeNull();
  });
});

describe("readSpotCheck", () => {
  it("reads rescued jobs with reason labels", async () => {
    const { readSpotCheck } = await import("./searchFunnel");
    const view = readSpotCheck({
      checked: 5,
      rescued: 1,
      unreadable: 0,
      rescued_jobs: [{ job_id: "123", title: "Dev", company: "Acme", score: 71, reason: "seniority" }],
    });
    expect(view).toEqual({
      checked: 5,
      rescued: 1,
      unreadable: 0,
      rescuedJobs: [{ jobId: "123", title: "Dev", company: "Acme", score: 71, reason: "Wrong seniority" }],
      skipped: null,
    });
  });

  it("says why the check didn't run, except on dry runs", async () => {
    const { readSpotCheck } = await import("./searchFunnel");
    expect(readSpotCheck({ checked: 0, skipped: "dry_run" })).toBeNull();
    expect(readSpotCheck({ checked: 0, skipped: "daily_limit" })?.skipped).toBe("today's scoring limit was already used");
    expect(readSpotCheck(undefined)).toBeNull();
  });
});
