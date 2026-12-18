import { describe, expect, it } from "vitest";
import { HEARTBEAT_STALE_MS, STALE_RUNNING_MS, isRunAlive, lastHeartbeat } from "./runHealth";

const t0 = Date.parse("2026-12-18T19:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

describe("isRunAlive", () => {
  it("is alive while the heartbeat is fresh, even for a long run", () => {
    const run = { status: "running", started_at: iso(t0), metrics: { heartbeat_at: iso(t0 + 5 * 3600_000) } };
    expect(isRunAlive(run, t0 + 5 * 3600_000 + 30_000)).toBe(true);
  });

  it("is gone once the heartbeat goes quiet", () => {
    const run = { status: "running", started_at: iso(t0), metrics: { heartbeat_at: iso(t0) } };
    expect(isRunAlive(run, t0 + HEARTBEAT_STALE_MS + 1)).toBe(false);
  });

  it("falls back to the start time for rows without a heartbeat", () => {
    const run = { status: "running", started_at: iso(t0), metrics: {} };
    expect(isRunAlive(run, t0 + 60_000)).toBe(true);
    expect(isRunAlive(run, t0 + STALE_RUNNING_MS + 1)).toBe(false);
  });

  it("is never alive for finished rows", () => {
    expect(isRunAlive({ status: "success", started_at: iso(t0) }, t0)).toBe(false);
  });

  it("ignores a malformed heartbeat", () => {
    expect(lastHeartbeat({ heartbeat_at: "nope" })).toBeNull();
    expect(lastHeartbeat(null)).toBeNull();
  });
});
