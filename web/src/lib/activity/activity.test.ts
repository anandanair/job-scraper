import { describe, expect, it } from "vitest";
import { ActivityRunInput, RECENT_SESSION_MS, SESSION_GAP_MS, STALE_RUNNING_MS, buildActivity } from "./activity";
import { createStepReporter, readStepProgress, StepProgress } from "./stepProgress";

const t0 = Date.parse("2026-12-18T19:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const run = (
  id: string,
  workflow_id: string,
  status: string,
  startMin: number,
  endMin?: number,
  extra: Partial<ActivityRunInput> = {}
): ActivityRunInput => ({
  id,
  workflow_id,
  status,
  started_at: iso(t0 + startMin * 60_000),
  completed_at: endMin === undefined ? null : iso(t0 + endMin * 60_000),
  ...extra,
});

describe("buildActivity", () => {
  it("is empty without runs", () => {
    expect(buildActivity([], t0).active).toBe(false);
    expect(buildActivity([], t0).steps).toEqual([]);
  });

  it("groups back-to-back runs into one session and follows the running step", () => {
    const runs = [
      run("old", "score_jobs", "success", -300, -290),
      run("a", "scrape_jobs", "success", 0, 20),
      run("b", "score_jobs", "running", 21),
    ];
    const a = buildActivity(runs, t0 + 25 * 60_000);
    expect(a.active).toBe(true);
    expect(a.steps.map((s) => s.runId)).toEqual(["a", "b"]);
    expect(a.current?.runId).toBe("b");
    expect(a.current?.label).toBe("Scoring jobs");
    expect(a.steps[0].label).toBe("Found new jobs");
  });

  it("splits sessions on a long gap", () => {
    const gap = SESSION_GAP_MS / 60_000 + 1;
    const runs = [run("a", "scrape_jobs", "success", 0, 10), run("b", "score_jobs", "running", 10 + gap)];
    expect(buildActivity(runs, t0 + (20 + gap) * 60_000).steps.map((s) => s.runId)).toEqual(["b"]);
  });

  it("keeps a finished session for a while, then hides it", () => {
    const runs = [run("a", "job_manager", "success", 0, 5)];
    expect(buildActivity(runs, t0 + 6 * 60_000).steps).toHaveLength(1);
    expect(buildActivity(runs, t0 + 5 * 60_000 + RECENT_SESSION_MS + 1).steps).toHaveLength(0);
  });

  it("treats a very old running row as stopped", () => {
    const runs = [run("a", "scrape_jobs", "running", 0)];
    const a = buildActivity(runs, t0 + STALE_RUNNING_MS + 1);
    expect(a.active).toBe(false);
  });

  it("explains failures in plain words and ignores unknown workflows", () => {
    const runs = [
      run("x", "something_else", "running", 0),
      run("a", "score_jobs", "failed", 0, 1, { error_message: "429 Too Many Requests" }),
    ];
    const a = buildActivity(runs, t0 + 2 * 60_000);
    expect(a.steps).toHaveLength(1);
    expect(a.steps[0].reason).toMatch(/usage limit/);
  });

  it("takes the time left from the running step's progress", () => {
    const progress: StepProgress = {
      kind: "step",
      done: 1,
      total: 4,
      failed: 0,
      current: null,
      items: [],
      etaAt: iso(t0 + 5 * 60_000),
      updatedAt: iso(t0),
    };
    const a = buildActivity([run("a", "score_jobs", "running", 0, undefined, { metrics: { progress } })], t0 + 60_000);
    expect(a.etaAt).toBe(progress.etaAt);
    expect(a.current?.progress?.total).toBe(4);
  });
});

describe("createStepReporter", () => {
  it("counts items, keeps recent ones newest first and estimates from measured time", () => {
    let now = t0;
    const published: StepProgress[] = [];
    const r = createStepReporter({
      total: 3,
      waitMs: 1_000,
      assumedItemMs: 10_000,
      publish: (p) => published.push(p),
      now: () => now,
    });

    r.start({ id: "1", title: "A", company: "X" });
    expect(published.at(-1)?.current?.state).toBe("working");
    // Before any measurement: 3 left × (10s + 1s wait)
    expect(Date.parse(published.at(-1)!.etaAt!)).toBe(t0 + 33_000);

    now += 4_000;
    r.finish("done", { score: 80 });
    // Measured 4s + 1s wait, 2 left
    expect(Date.parse(published.at(-1)!.etaAt!)).toBe(now + 10_000);

    r.start({ id: "2", title: "B", company: "Y" });
    now += 2_000;
    r.finish("failed");
    r.skip();
    const last = published.at(-1)!;
    expect(last.done).toBe(3);
    expect(last.failed).toBe(1);
    expect(last.items.map((i) => i.id)).toEqual(["2", "1"]);
    expect(last.items[1].score).toBe(80);
    expect(last.etaAt).toBeNull();
    expect(readStepProgress({ progress: last })).toEqual(last);
    expect(readStepProgress({ progress: { sites: [] } })).toBeNull();
    // Older runs stored the list as `recent`
    const { items, ...rest } = last;
    expect(readStepProgress({ progress: { ...rest, recent: items } })?.items).toEqual(items);
  });
});
