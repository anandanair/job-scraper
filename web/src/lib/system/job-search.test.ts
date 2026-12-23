import { beforeEach, describe, expect, it, vi } from "vitest";

type Exit = (result: { stopped: boolean }) => void;
const runner = vi.hoisted(() => ({
  running: new Map<string, unknown>(),
  exits: new Map<string, (result: { stopped: boolean }) => void>(),
  start: vi.fn(),
  stop: vi.fn(),
}));
const db = vi.hoisted(() => ({ rows: [] as unknown[] }));
const plan = vi.hoisted(() => ({ status: "active" }));

vi.mock("./workflow-runner", () => ({
  WorkflowError: class extends Error {
    constructor(message: string, readonly status: number) {
      super(message);
    }
  },
  runningProcesses: runner.running,
  pruneDeadProcesses: () => {},
  startWorkflow: runner.start,
  stopWorkflow: runner.stop,
}));
vi.mock("@/utils/supabase/server", () => ({
  isSupabaseConfigured: () => true,
  createSupabaseStaticClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ gte: async () => ({ data: db.rows, error: null }) }) }) }),
  }),
}));

vi.mock("@/lib/plan/store", () => ({ getPlanState: async () => ({ status: plan.status }) }));

import { getJobSearch, startJobSearch, stopJobSearch } from "./job-search";

const started = () => runner.start.mock.calls.map(([id]) => id);
const exit = (id: string, stopped = false) => {
  runner.running.delete(id);
  runner.exits.get(id)?.({ stopped });
};

beforeEach(async () => {
  await stopJobSearch();
  runner.running.clear();
  runner.exits.clear();
  db.rows = [];
  plan.status = "active";
  runner.start.mockReset().mockImplementation((id: string, options: { onExit: Exit }) => {
    runner.running.set(id, {});
    runner.exits.set(id, options.onExit);
  });
  runner.stop.mockReset().mockImplementation(async (id: string) => exit(id, true));
});

describe("job search", () => {
  it("finds jobs, then scores them, without skipping the limits", async () => {
    await startJobSearch();
    expect(started()).toEqual(["scrape_jobs"]);
    exit("scrape_jobs");
    expect(started()).toEqual(["scrape_jobs", "score_jobs"]);
    expect(getJobSearch()).not.toBeNull();
    exit("score_jobs");
    expect(getJobSearch()).toBeNull();
    for (const [, options] of runner.start.mock.calls) expect(Object.keys(options)).toEqual(["onExit"]);
  });

  it("stops the whole search, not just the current step", async () => {
    await startJobSearch();
    expect(await stopJobSearch()).toBe(true);
    expect(runner.stop).toHaveBeenCalledWith("scrape_jobs");
    expect(started()).toEqual(["scrape_jobs"]);
    expect(getJobSearch()).toBeNull();
    expect(await stopJobSearch()).toBe(false);
  });

  it("ends when the step was stopped on the computer", async () => {
    await startJobSearch();
    exit("scrape_jobs", true);
    expect(started()).toEqual(["scrape_jobs"]);
    expect(getJobSearch()).toBeNull();
  });

  it("waits until the search plan is approved", async () => {
    plan.status = "draft";
    await expect(startJobSearch()).rejects.toMatchObject({ status: 409, message: expect.stringContaining("search plan") });
    expect(started()).toEqual([]);
    expect(getJobSearch()).toBeNull();
  });

  it("starts only one search for two quick taps", async () => {
    const results = await Promise.allSettled([startJobSearch(), startJobSearch()]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(started()).toEqual(["scrape_jobs"]);
  });

  it("refuses while anything else is running", async () => {
    runner.running.set("customize_resumes", {});
    await expect(startJobSearch()).rejects.toMatchObject({ status: 409 });
    runner.running.clear();

    const now = new Date().toISOString();
    db.rows = [{ id: "1", workflow_id: "score_jobs", status: "running", started_at: now, metrics: { heartbeat_at: now } }];
    await expect(startJobSearch()).rejects.toMatchObject({ status: 409 });
    expect(started()).toEqual([]);
    expect(getJobSearch()).toBeNull();
  });

  it("can be started again after a failed start", async () => {
    runner.start.mockImplementationOnce(() => {
      throw new Error("no worker");
    });
    await expect(startJobSearch()).rejects.toThrow("no worker");
    await startJobSearch();
    expect(getJobSearch()).not.toBeNull();
  });
});
