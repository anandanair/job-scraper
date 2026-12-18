import { describe, expect, it } from "vitest";
import {
  BANNER_MAX_AGE_MS,
  FirstRunRun,
  START_TIMEOUT_MS,
  deriveFirstRunStatus,
  friendlyRunError,
  shouldShowFirstRunBanner,
} from "./firstRun";

const since = "2026-12-18T10:00:00.000Z";
const t0 = new Date(since).getTime();
const run = (workflow_id: string, status: string, error_message?: string): FirstRunRun => ({
  workflow_id,
  status,
  error_message,
});

const base = { since, now: t0 + 60_000, runs: [] as FirstRunRun[], found: 0, scored: 0, scoreLimit: 10 };

describe("deriveFirstRunStatus", () => {
  it("is searching before the scrape row exists, then fails after the start timeout", () => {
    expect(deriveFirstRunStatus(base).stage).toBe("searching");
    const late = deriveFirstRunStatus({ ...base, now: t0 + START_TIMEOUT_MS + 1 });
    expect(late.stage).toBe("failed");
    expect(late.reason).toMatch(/didn't start/);
  });

  it("is searching while the scrape runs", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "running")] }).stage).toBe("searching");
  });

  it("reports no jobs when the scrape finished empty", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "success")] }).stage).toBe("no_jobs");
  });

  it("explains a failed scrape with nothing found", () => {
    const s = deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "failed", "getaddrinfo ENOTFOUND")] });
    expect(s.stage).toBe("failed");
    expect(s.reason).toMatch(/internet/);
  });

  it("scores until the target, then is ready while the rest keeps working", () => {
    const scoring = deriveFirstRunStatus({ ...base, runs: [run("score_jobs", "running"), run("scrape_jobs", "success")], found: 40, scored: 2 });
    expect(scoring.stage).toBe("scoring");
    expect(scoring.scoreTarget).toBe(5);

    const ready = deriveFirstRunStatus({ ...base, runs: [run("score_jobs", "running"), run("scrape_jobs", "success")], found: 40, scored: 5 });
    expect(ready.stage).toBe("ready");
    expect(ready.stillWorking).toBe(true);
  });

  it("caps the target by jobs found and the per-run scoring limit", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "success")], found: 3 }).scoreTarget).toBe(3);
    expect(deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "success")], found: 30, scoreLimit: 2 }).scoreTarget).toBe(2);
  });

  it("is ready with partial scores when scoring ends early, failed when none scored", () => {
    const runs = [run("score_jobs", "warning", "429 Too Many Requests"), run("scrape_jobs", "success")];
    expect(deriveFirstRunStatus({ ...base, runs, found: 20, scored: 2 }).stage).toBe("ready");
    const none = deriveFirstRunStatus({ ...base, runs, found: 20, scored: 0 });
    expect(none.stage).toBe("failed");
    expect(none.reason).toMatch(/usage limit/);
  });

  it("stops working once the job manager finishes", () => {
    const runs = [run("job_manager", "success"), run("score_jobs", "success"), run("scrape_jobs", "success")];
    expect(deriveFirstRunStatus({ ...base, runs, found: 20, scored: 10 }).stillWorking).toBe(false);
  });
});

describe("friendlyRunError", () => {
  it("maps common failures", () => {
    expect(friendlyRunError("401 Unauthorized")).toMatch(/refused/);
    expect(friendlyRunError("LinkedIn returned 999")).toMatch(/blocked/);
    expect(friendlyRunError("weird")).toMatch(/Something went wrong/);
  });
});

describe("shouldShowFirstRunBanner", () => {
  const working = deriveFirstRunStatus({ ...base, runs: [run("score_jobs", "running"), run("scrape_jobs", "success")], found: 40, scored: 6 });
  it("shows while still working and hides when old or finished", () => {
    expect(shouldShowFirstRunBanner(since, t0 + 1000, working)).toBe(true);
    expect(shouldShowFirstRunBanner(since, t0 + BANNER_MAX_AGE_MS + 1, working)).toBe(false);
    expect(shouldShowFirstRunBanner(null, t0, working)).toBe(false);
    expect(shouldShowFirstRunBanner(since, t0, { ...working, stillWorking: false })).toBe(false);
  });
});
