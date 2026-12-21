import { describe, expect, it } from "vitest";
import {
  FAST_SITE_TIMING,
  RATE_LIMIT_CUSHION_MS,
  SiteProgress,
  SiteTiming,
  estimateRemainingMs,
  formatTimeLeft,
  formatTimeLeftShort,
  applySiteEvent,
  pagesStillToTry,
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

describe("cooldowns and failed job pages", () => {
  const t0 = Date.parse("2026-12-18T20:00:00.000Z");

  it("counts the wait the site is in, then expects one more", () => {
    const s = site({ searchesLeft: 0, pagesLeft: 3 });
    applySiteEvent(s, { kind: "cooling_down", seconds: 120, attempt: 2 }, t0);
    expect(s.rateLimits).toBe(1);
    expect(s.detail).toMatch(/waiting 2 minutes to keep your access safe/);
    // 2 min wait + 3 pages × 20s, no extra cushion while already waiting
    expect(siteRemainingMs(s, LI, t0)).toBe(120_000 + 60_000);
    // Halfway through the wait
    expect(siteRemainingMs(s, LI, t0 + 60_000)).toBe(60_000 + 60_000);
    // Wait over: the next fetch clears it, and one more wait is likely
    applySiteEvent(s, { kind: "fetching", index: 1, total: 4, attempted: 2, candidates: 10 }, t0 + 120_000);
    expect(s.cooldownUntil).toBeNull();
    expect(siteRemainingMs(s, LI, t0 + 120_000)).toBe(s.pagesLeft * 20_000 + RATE_LIMIT_CUSHION_MS);
  });

  it("doesn't count a stop twice after waits", () => {
    const s = site({});
    applySiteEvent(s, { kind: "cooling_down", seconds: 60, attempt: 1 }, t0);
    applySiteEvent(s, { kind: "cooling_down", seconds: 120, attempt: 2 }, t0);
    applySiteEvent(s, { kind: "blocked", reason: "throttled", until: null, message: "LinkedIn kept asking us to slow down" }, t0);
    expect(s.rateLimits).toBe(2);
  });

  it("counts a cooldown left over in an older run row", () => {
    const s = site({ searchesLeft: 0, pagesLeft: 3, rateLimited: true, cooldownUntil: new Date(t0 + 120_000).toISOString() });
    // 2 min cooldown + 3 pages × 20s, no extra cushion while already cooling down
    expect(siteRemainingMs(s, LI, t0)).toBe(120_000 + 60_000);
    // The next event clears it
    applySiteEvent(s, { kind: "fetching", index: 1, total: 4, attempted: 2, candidates: 10 });
    expect(s.cooldownUntil).toBeNull();
  });

  it("stops the site with a plain message when it is blocked", () => {
    const s = site({ searchesLeft: 2, pagesLeft: 5 });
    applySiteEvent(s, {
      kind: "blocked",
      reason: "throttled",
      until: new Date(t0 + 3_600_000).toISOString(),
      message: "LinkedIn asked us to slow down, so we paused LinkedIn to keep your access safe.",
    });
    expect(s.rateLimits).toBe(1);
    expect(s.searchesLeft).toBe(0);
    expect(s.pagesLeft).toBe(0);
    expect(s.detail).toMatch(/asked us to slow down/);
    expect(siteRemainingMs(s, LI, t0)).toBe(0);
  });

  it("doesn't count a missing browser part as a rate limit", () => {
    const s = site({});
    applySiteEvent(s, { kind: "blocked", reason: "no_impersonation", until: null, message: "LinkedIn was skipped" });
    expect(s.rateLimits ?? 0).toBe(0);
  });

  it("plans for failed pages using the success rate so far", () => {
    // 2 found from 4 tried, 3 more wanted: about 6 more pages, but only 5 candidates left
    expect(pagesStillToTry({ index: 2, total: 5, attempted: 4, candidates: 9 })).toBe(5);
    expect(pagesStillToTry({ index: 2, total: 5, attempted: 4, candidates: 20 })).toBe(6);
    // Nothing tried yet: one page per job
    expect(pagesStillToTry({ index: 0, total: 5, attempted: 0, candidates: 20 })).toBe(5);
    expect(pagesStillToTry({ index: 5, total: 5 })).toBe(0);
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
    expect(formatTimeLeft(0)).toBe("Taking a bit longer");
    expect(formatTimeLeft(-5)).toBe("Taking a bit longer");
    expect(formatTimeLeft(45_000)).toBe("Less than a minute left");
    expect(formatTimeLeft(150_000)).toBe("~3 min left");
    expect(formatTimeLeftShort(0)).toBe("A bit longer");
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
