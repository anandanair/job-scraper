import { describe, expect, it } from "vitest";
import {
  BANNER_MAX_AGE_MS,
  FirstRunRun,
  START_TIMEOUT_MS,
  deriveFirstRunStatus,
  FirstRunJob,
  friendlyRunError,
  pickTopMatches,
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

describe("deriveFirstRunStatus with the quick first batch", () => {
  const progress = {
    phase: "searching",
    target: 10,
    saved: 2,
    scored: 1,
    scoreFailed: 0,
    scoringError: null,
    etaAt: "2026-12-18T10:04:00.000Z",
    updatedAt: since,
    sites: [{ id: "linkedin", label: "LinkedIn", state: "searching", found: 2, searchesLeft: 1, pagesLeft: 3 }],
  };
  const batch = (status: string, over: Record<string, unknown> = {}, error_message?: string): FirstRunRun => ({
    ...run("first_run", status, error_message),
    metrics: { progress: { ...progress, ...over } },
  });

  it("follows the batch's sites and time left while it runs", () => {
    const s = deriveFirstRunStatus({ ...base, runs: [batch("running")], found: 2, scored: 1 });
    expect(s.stage).toBe("searching");
    expect(s.sites).toHaveLength(1);
    expect(s.etaAt).toBe(progress.etaAt);
    expect(s.batchTarget).toBe(10);
  });

  it("shows the scoring step once only scoring is left", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [batch("running", { phase: "scoring" })], found: 6, scored: 2 }).stage).toBe(
      "scoring"
    );
  });

  it("is ready early when enough jobs are scored, even if a site is still going", () => {
    const s = deriveFirstRunStatus({ ...base, runs: [batch("running")], found: 7, scored: 5 });
    expect(s.stage).toBe("ready");
    expect(s.stillWorking).toBe(true);
  });

  it("is ready when the batch is done with anything scored", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "running"), batch("success")], found: 4, scored: 2 }).stage).toBe(
      "ready"
    );
  });

  it("keeps looking when the batch found nothing but the full search is still to come", () => {
    const s = deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "running"), batch("success")] });
    expect(s.stage).toBe("searching");
    expect(s.lookingFurther).toBe(true);
    const done = deriveFirstRunStatus({ ...base, runs: [run("scrape_jobs", "success"), batch("success")] });
    expect(done.stage).toBe("no_jobs");
  });

  it("explains a failed batch with nothing found", () => {
    const s = deriveFirstRunStatus({ ...base, runs: [batch("failed", {}, "LinkedIn returned 999")] });
    expect(s.stage).toBe("failed");
    expect(s.reason).toMatch(/blocked/);
  });

  it("explains why nothing was scored", () => {
    const s = deriveFirstRunStatus({
      ...base,
      runs: [batch("success", { scoringError: "Your AI key was refused." })],
      found: 5,
      scored: 0,
    });
    expect(s.stage).toBe("failed");
    expect(s.reason).toBe("Your AI key was refused.");
  });
});

describe("pickTopMatches", () => {
  const job = (job_id: string, total_score: number | null): FirstRunJob => ({
    job_id,
    job_title: job_id,
    company: "Acme",
    provider: "linkedin",
    total_score,
  });
  it("keeps the 3 best scored jobs, highest first", () => {
    const top = pickTopMatches([job("a", 50), job("b", null), job("c", 90), job("d", 70), job("e", 60)]);
    expect(top.map((j) => j.job_id)).toEqual(["c", "d", "e"]);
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

describe("deriveFirstRunStatus with visits", () => {
  const first = (over: object, status = "success"): FirstRunRun => ({
    workflow_id: "first_run",
    status,
    metrics: { progress: { phase: "done", target: 10, saved: 0, scored: 5, checked: 5, scoreFailed: 0, scoringError: null, etaAt: null, updatedAt: since, sites: [], items: [], ...over } },
  });

  it("shows Maybe jobs instead of saying nothing was found, once it stopped looking further", () => {
    const maybe = { ...base, maybe: 4 };
    expect(deriveFirstRunStatus({ ...maybe, runs: [run("visit", "running"), first({})] })).toMatchObject({ stage: "searching", lookingFurther: true });
    expect(deriveFirstRunStatus({ ...maybe, runs: [run("visit", "success"), first({})] })).toMatchObject({ stage: "only_maybe", maybe: 4, stillWorking: false });
  });

  it("looks further with a visit when the quick one found nothing, then says so", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [first({})] })).toMatchObject({ stage: "searching", lookingFurther: true, checked: 5 });
    expect(deriveFirstRunStatus({ ...base, runs: [run("visit", "running"), first({})] }).lookingFurther).toBe(true);
    expect(deriveFirstRunStatus({ ...base, runs: [run("visit", "success"), first({})] }).stage).toBe("no_jobs");
  });

  it("is ready with the jobs of the quick visit, and done after the visit that follows", () => {
    const found = { ...base, found: 2, scored: 2 };
    expect(deriveFirstRunStatus({ ...found, runs: [run("visit", "running"), first({})] })).toMatchObject({ stage: "ready", stillWorking: true });
    expect(deriveFirstRunStatus({ ...found, runs: [run("visit", "success"), first({})] })).toMatchObject({ stage: "ready", stillWorking: false });
  });

  it("explains it when the AI couldn't check anything", () => {
    expect(deriveFirstRunStatus({ ...base, runs: [first({ scoringError: "No AI key." })] })).toMatchObject({ stage: "failed", reason: "No AI key." });
  });
});
