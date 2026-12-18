/**
 * Whether a "running" automation_runs row is really still running. Workers write
 * metrics.heartbeat_at at least every 15s (lib/telemetry.ts), wherever they run (this computer,
 * the desktop app, GitHub). Pure, shared by the run-history cleanup and the Live activity panel.
 */

/** No heartbeat for this long means the worker is gone. */
export const HEARTBEAT_STALE_MS = 2 * 60 * 1000;
/** Rows from before heartbeats existed: treated as gone after this long. */
export const STALE_RUNNING_MS = 3 * 60 * 60 * 1000;

export interface RunHealthInput {
  status: string;
  started_at: string;
  metrics?: unknown;
}

export function lastHeartbeat(metrics: unknown): number | null {
  if (!metrics || typeof metrics !== "object") return null;
  const at = (metrics as { heartbeat_at?: unknown }).heartbeat_at;
  if (typeof at !== "string") return null;
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? ms : null;
}

/** A "running" row whose worker is still alive. Rows in any other status are not running. */
export function isRunAlive(run: RunHealthInput, now: number): boolean {
  if (run.status !== "running") return false;
  const beat = lastHeartbeat(run.metrics);
  if (beat !== null) return now - beat <= HEARTBEAT_STALE_MS;
  const started = Date.parse(run.started_at);
  return Number.isFinite(started) && now - started <= STALE_RUNNING_MS;
}
