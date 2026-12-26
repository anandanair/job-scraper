import { describe, expect, it } from "vitest";
import { RunReportInput, buildRunReport, formatRunDuration } from "./runReport";
import type { StepProgress } from "./stepProgress";

const t0 = Date.parse("2026-12-18T19:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const base = (over: Partial<RunReportInput>): RunReportInput => ({
  id: "r1",
  workflow_id: "score_jobs",
  status: "success",
  started_at: iso(t0),
  completed_at: iso(t0 + 240_000),
  duration_seconds: 240,
  trigger_type: "schedule",
  metrics: {},
  ...over,
});
const step = (over: Partial<StepProgress>): StepProgress => ({
  kind: "step",
  done: 0,
  total: 0,
  failed: 0,
  current: null,
  items: [],
  etaAt: null,
  updatedAt: iso(t0),
  ...over,
});

describe("buildRunReport", () => {
  it("ignores unknown workflows", () => {
    expect(buildRunReport(base({ workflow_id: "mystery" }), t0)).toBeNull();
  });

  it("describes a running scoring run live, with time left", () => {
    const progress = step({
      done: 3,
      total: 12,
      current: { id: "j4", title: "Data Engineer", company: "Grab", state: "working" },
      etaAt: iso(t0 + 300_000),
    });
    const r = buildRunReport(
      base({ status: "running", completed_at: null, metrics: { progress, heartbeat_at: iso(t0) } }),
      t0 + 30_000
    )!;
    expect(r.title).toBe("Scoring jobs");
    expect(r.pill).toBe("Running");
    expect(r.headline).toBe('Reading "Data Engineer" at Grab.');
    expect(r.stats[0]).toEqual({ label: "Scored", value: "3 of 12" });
    expect(r.percent).toBe(25);
    expect(r.etaAt).toBe(progress.etaAt);
    expect(r.current?.id).toBe("j4");
    expect(r.legacy).toBe(false);
  });

  it("summarises a finished scoring run and notes failures", () => {
    const progress = step({
      done: 5,
      total: 5,
      failed: 2,
      items: [
        { id: "a", title: "A", company: "X", state: "done", score: 80 },
        { id: "b", title: "B", company: "Y", state: "failed" },
      ],
    });
    const r = buildRunReport(base({ metrics: { progress } }), t0 + 300_000)!;
    expect(r.title).toBe("Scored jobs");
    expect(r.headline).toBe("3 jobs scored against your resume.");
    expect(r.tone).toBe("notes");
    expect(r.pill).toBe("Done, with notes");
    expect(r.notes).toContain("2 jobs couldn't be scored.");
    expect(r.items).toHaveLength(2);
    expect(r.durationSeconds).toBe(240);
    expect(r.trigger).toBe("Scheduled");
  });

  it("describes older runs from their final counts", () => {
    const scrape = buildRunReport(
      base({ workflow_id: "scrape_jobs", metrics: { jobs_saved: 14, sources: ["linkedin", "careers_future", "ats"] } }),
      t0
    )!;
    expect(scrape.legacy).toBe(true);
    expect(scrape.headline).toBe("14 new jobs from 3 sites.");
    expect(scrape.items).toEqual([]);

    const tailor = buildRunReport(base({ workflow_id: "customize_resumes", metrics: { resumes_tailored: 1, failed_count: 1 } }), t0)!;
    expect(tailor.headline).toBe("1 tailored resume ready.");
    expect(tailor.notes).toContain("1 resume couldn't be written.");

    const cleanup = buildRunReport(base({ workflow_id: "job_manager", metrics: { jobs_checked: 8, jobs_closed: 2 } }), t0)!;
    expect(cleanup.headline).toBe("8 older jobs checked, 2 closed.");
    expect(cleanup.stats).toEqual([
      { label: "Checked", value: "8" },
      { label: "Closed", value: "2" },
    ]);

    const limit = buildRunReport(base({ metrics: { daily_limit_reached: true } }), t0)!;
    expect(limit.headline).toMatch(/limit was already reached/);
  });

  it("turns rate limits into plain notes instead of a warning count", () => {
    const progress = step({
      done: 4,
      sites: [
        { id: "linkedin", label: "LinkedIn", state: "done", found: 4, searchesLeft: 0, pagesLeft: 0, rateLimits: 5 },
        { id: "remote_ok", label: "RemoteOK", state: "failed", found: 0, searchesLeft: 0, pagesLeft: 0, error: "Blocked" },
      ],
    });
    const r = buildRunReport(base({ workflow_id: "scrape_jobs", status: "warning", warning_count: 9, metrics: { progress } }), t0)!;
    expect(r.notes).toEqual(["LinkedIn slowed us down 5 times.", "RemoteOK: Blocked"]);
    expect(r.headline).toBe("4 new jobs from 2 sites.");
  });

  it("says when today's search limit is used up", () => {
    const site = { id: "linkedin" as const, label: "LinkedIn", state: "skipped" as const, found: 0, searchesLeft: 0, pagesLeft: 0 };
    const headline = (sites: object[]) =>
      buildRunReport(base({ workflow_id: "scrape_jobs", metrics: { progress: { ...step({ done: 0 }), sites } } }), t0)!.headline;
    const used = { ...site, error: "Today's limit for this site is reached" };
    expect(headline([used])).toMatch(/today's search limit/);
    expect(headline([used, { ...site, state: "done", error: null }])).toBe("No new jobs this time.");
  });

  it("mentions other warnings only when nothing else explains them", () => {
    const r = buildRunReport(base({ status: "warning", warning_count: 3, metrics: { progress: step({ done: 2 }) } }), t0)!;
    expect(r.notes).toEqual(["Finished with 3 warnings. See Technical details."]);
  });

  it("explains failed and stopped runs", () => {
    const failed = buildRunReport(base({ status: "failed", error_message: "401 Unauthorized" }), t0)!;
    expect(failed.pill).toBe("Didn't finish");
    expect(failed.headline).toMatch(/refused/);

    const gone = buildRunReport(
      base({ status: "running", completed_at: null, metrics: { heartbeat_at: iso(t0) } }),
      t0 + 10 * 60_000
    )!;
    expect(gone.status).toBe("stopped");
    expect(gone.reason).toMatch(/stopped before it finished/);

    const byHand = buildRunReport(base({ status: "stopped", error_message: "Process manually terminated by user (PID: 12)." }), t0)!;
    expect(byHand.reason).toMatch(/You stopped it/);
  });

  it("reads the quick first search, with its jobs", () => {
    const r = buildRunReport(
      base({
        workflow_id: "first_run",
        trigger_type: "local_web",
        metrics: {
          progress: {
            phase: "done",
            target: 10,
            saved: 6,
            scored: 5,
            scoreFailed: 0,
            etaAt: null,
            updatedAt: iso(t0),
            sites: [],
            items: [{ id: "x", title: "Analyst", company: "Shopee", state: "done", score: 72 }],
          },
        },
      }),
      t0
    )!;
    expect(r.headline).toBe("6 jobs found, 5 scored against your resume.");
    expect(r.items[0].score).toBe(72);
    expect(r.trigger).toBe("Started by you");
  });
});

describe("formatRunDuration", () => {
  it("reads naturally", () => {
    expect(formatRunDuration(null)).toBeNull();
    expect(formatRunDuration(12)).toBe("12s");
    expect(formatRunDuration(250)).toBe("4 min");
    expect(formatRunDuration(3900)).toBe("1 h 5 min");
  });
});

describe("a visit", () => {
  const site = { id: "linkedin" as const, label: "LinkedIn", state: "searching" as const, detail: 'Reading "Nurse" at Clinic', found: 12, searchesLeft: 0, pagesLeft: 0 };
  const items = [
    { id: "a", title: "Nurse", company: "Clinic", state: "done" as const, score: 82, note: null },
    { id: "b", title: "Carer", company: "Home", state: "done" as const, score: 64, note: "Maybe: shift work" },
  ];
  const values = (r: ReturnType<typeof buildRunReport>) => r!.stats.map((s) => `${s.label} ${s.value}`);

  it("counts from its job sites while it runs", () => {
    const progress = step({ done: 5, items, sites: [site] });
    const r = buildRunReport(base({ workflow_id: "visit", status: "running", completed_at: null, metrics: { progress, heartbeat_at: iso(t0) } }), t0);
    expect(r!.title).toBe("Looking for jobs");
    expect(values(r)).toEqual(["New jobs 12", "Checked 5", "Good 1", "Maybe 1"]);
  });

  it("uses the stored counts and says what went wrong once", () => {
    const problem = "LinkedIn blocked us.";
    const visit = { found: 40, checked: 10, good: 3, maybe: 2, failed: 1, problems: [problem] };
    const progress = step({ done: 10, items, sites: [{ ...site, state: "failed", error: problem }] });
    const r = buildRunReport(base({ workflow_id: "visit", metrics: { visit, progress } }), t0 + 300_000);
    expect(r!.title).toBe("Looked for jobs");
    expect(r!.headline).toContain("40 new jobs, 10 checked: 3 good, 2 maybe");
    expect(values(r)).toEqual(["New jobs 40", "Checked 10", "Good 3", "Maybe 2"]);
    expect(r!.notes.filter((n) => n.includes(problem))).toHaveLength(1);
    expect(r!.notes.join(" ")).toContain("1 job couldn't be read");
  });
});
