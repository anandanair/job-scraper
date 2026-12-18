import { describe, expect, it } from "vitest";
import {
  FAST_SITE_TIMING,
  RATE_LIMIT_CUSHION_MS,
  SiteProgress,
  SiteTiming,
  estimateRemainingMs,
  formatTimeLeft,
  formatTimeLeftShort,
  linkedInTiming,
  readFirstRunProgress,
  siteRemainingMs,
} from "./firstRunProgress";

const site = (over: Partial<SiteProgress>): SiteProgress => ({
  id: "linkedin",
  label: "LinkedIn",
  state: "searching",
  found: 0,
  searchesLeft: 0,
  pagesLeft: 0,
  ...over,
});

const LI: SiteTiming = { searchMs: 30_000, pageMs: 20_000, triageMs: 15_000 };

describe("linkedInTiming", () => {
  it("uses the mean of the configured waits plus request time", () => {
    const t = linkedInTiming({
      searchQueryMinDelay: 15,
      searchQueryMaxDelay: 30,
      detailFetchMinDelay: 12,
      detailFetchMaxDelay: 22,
    });
    expect(t.searchMs).toBe(22_500 + 8_000);
    expect(t.pageMs).toBe(17_000 + 2_000);
  });
});

describe("siteRemainingMs", () => {
  it("is zero for finished, failed or skipped sites", () => {
    for (const state of ["done", "failed", "skipped"] as const) {
      expect(siteRemainingMs(site({ state, searchesLeft: 3, pagesLeft: 5 }), LI)).toBe(0);
    }
  });

  it("adds searches, triage and pages while searching", () => {
    expect(siteRemainingMs(site({ searchesLeft: 2, pagesLeft: 5 }), LI)).toBe(2 * 30_000 + 15_000 + 5 * 20_000);
  });

  it("skips triage once searches are done and adds a cushion after a rate limit", () => {
    expect(siteRemainingMs(site({ searchesLeft: 0, pagesLeft: 2, rateLimited: true }), LI)).toBe(
      2 * 20_000 + RATE_LIMIT_CUSHION_MS
    );
  });
});

describe("estimateRemainingMs", () => {
  it("is driven by the slowest site when scoring keeps up", () => {
    const ms = estimateRemainingMs({
      sites: [
        site({ id: "linkedin", searchesLeft: 0, pagesLeft: 3 }),
        site({ id: "remote_ok", state: "done" }),
      ],
      timings: { linkedin: LI },
      unscored: 0,
      msPerScore: 10_000,
    });
    // 3 pages × 20s, then the last job's score
    expect(ms).toBe(60_000 + 10_000);
  });

  it("is driven by scoring when many jobs are waiting", () => {
    const ms = estimateRemainingMs({
      sites: [site({ id: "remote_ok", searchesLeft: 0, pagesLeft: 1 })],
      timings: { remote_ok: FAST_SITE_TIMING },
      unscored: 8,
      msPerScore: 15_000,
    });
    expect(ms).toBe((8 + 1) * 15_000);
  });

  it("ignores scoring when it is off", () => {
    const ms = estimateRemainingMs({
      sites: [site({ id: "linkedin", searchesLeft: 0, pagesLeft: 1 })],
      timings: { linkedin: LI },
      unscored: 20,
      msPerScore: 15_000,
      scoringOff: true,
    });
    expect(ms).toBe(20_000);
  });

  it("is zero when everything is finished", () => {
    expect(
      estimateRemainingMs({ sites: [site({ state: "done" })], timings: {}, unscored: 0, msPerScore: 10_000 })
    ).toBe(0);
  });
});

describe("formatTimeLeft", () => {
  it("rounds to minutes and says when it's almost done", () => {
    expect(formatTimeLeft(0)).toBe("Almost done");
    expect(formatTimeLeft(-5)).toBe("Almost done");
    expect(formatTimeLeft(45_000)).toBe("Less than a minute left");
    expect(formatTimeLeft(150_000)).toBe("~3 min left");
    expect(formatTimeLeftShort(0)).toBe("Almost done");
    expect(formatTimeLeftShort(30_000)).toBe("< 1 min");
    expect(formatTimeLeftShort(240_000)).toBe("~4 min");
  });
});

describe("readFirstRunProgress", () => {
  it("reads progress from run metrics and rejects anything else", () => {
    expect(readFirstRunProgress(null)).toBeNull();
    expect(readFirstRunProgress({ jobs_saved: 3 })).toBeNull();
    expect(readFirstRunProgress({ progress: { sites: "nope" } })).toBeNull();
    const progress = { sites: [], saved: 1 };
    // Older runs have no item list: it reads as empty
    expect(readFirstRunProgress({ progress })).toEqual({ ...progress, items: [] });
  });
});
