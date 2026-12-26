import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), resolve: vi.fn() }));
vi.mock("child_process", () => ({ spawn: mocks.spawn, execSync: vi.fn(), default: { spawn: mocks.spawn, execSync: vi.fn() } }));
vi.mock("./worker-command", () => ({ resolveWorkerCommand: mocks.resolve }));
vi.mock("@/lib/db/move/lock", () => ({ isMoveInProgress: () => false }));
vi.mock("@/utils/supabase/server", () => ({ isSupabaseConfigured: () => false, createSupabaseStaticClient: vi.fn() }));

import { runningProcesses, startWorkflow } from "./workflow-runner";

beforeEach(() => {
  runningProcesses.clear();
  mocks.spawn.mockReset().mockImplementation(() => Object.assign(new EventEmitter(), { pid: 4242 }));
  mocks.resolve.mockReset().mockReturnValue({ command: "node", args: ["tsx", "job-manager.ts"], cwd: "/web", env: { EXTRA: "1" } });
});

describe("startWorkflow", () => {
  it("runs the worker the shared resolver picks, so a source checkout never runs an outdated one", () => {
    startWorkflow("job_manager", { force: true, limit: 5 });
    expect(mocks.resolve.mock.calls[0][0]).toBe("job-manager");
    const [command, args, options] = mocks.spawn.mock.calls[0];
    expect([command, ...args]).toEqual(["node", "tsx", "job-manager.ts", "--force", "--limit=5"]);
    expect(options).toMatchObject({ cwd: "/web", env: { EXTRA: "1", TRIGGER_TYPE: "local_web" } });
  });

  it("says so when there is no worker to run", () => {
    mocks.resolve.mockReturnValue(null);
    expect(() => startWorkflow("customize_resumes")).toThrow(/Couldn't find the worker/);
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it("can't start the tasks of older versions", () => {
    for (const id of ["scrape_jobs", "score_jobs", "first_run"] as const) expect(() => startWorkflow(id)).toThrow(/Couldn't find the worker/);
  });
});
