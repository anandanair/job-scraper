/**
 * Live progress for the background workers (find, score, tailor, clean up), stored in
 * automation_runs.metrics.progress and shown in plain words in the Live activity panel.
 * The quick first batch after setup uses its own richer shape (lib/setup/firstRunProgress.ts).
 */
import type { SiteProgress } from "@/lib/setup/firstRunProgress";

export type ActivityItemState = "working" | "done" | "failed" | "skipped";

/** One job a worker is handling or has handled. */
export interface ActivityItem {
  id: string;
  title: string | null;
  company: string | null;
  state: ActivityItemState;
  /** A score to show (match score, or the new score after tailoring). */
  score?: number | null;
  /** Short plain-language result, e.g. "Still open", "Closed", "Resume ready". */
  note?: string | null;
}

export interface StepProgress {
  kind: "step";
  /** Items handled so far (done, failed or skipped). */
  done: number;
  /** Items this run plans to handle. */
  total: number;
  failed: number;
  /** The item being worked on right now. */
  current: ActivityItem | null;
  /** Finished items, newest first. */
  recent: ActivityItem[];
  /** ISO time the step is expected to finish, or null when unknown. */
  etaAt: string | null;
  /** Job search only: one entry per job site. */
  sites?: SiteProgress[];
  updatedAt: string;
}

/** How many finished items the panel keeps. */
export const RECENT_ITEMS = 12;

export function readStepProgress(metrics: unknown): StepProgress | null {
  if (!metrics || typeof metrics !== "object") return null;
  const progress = (metrics as { progress?: unknown }).progress;
  if (!progress || typeof progress !== "object") return null;
  return (progress as StepProgress).kind === "step" ? (progress as StepProgress) : null;
}

export interface StepReporterOptions {
  total: number;
  /** Planned wait between items (e.g. the AI request delay), added to the time estimate. */
  waitMs?: number;
  /** Assumed time per item before any item has finished. */
  assumedItemMs: number;
  /** Receives the progress to store (ctx.setMetrics({ progress })). */
  publish: (progress: StepProgress) => void;
  now?: () => number;
}

/**
 * Tracks a worker's loop and publishes StepProgress: call start(item) before each item and
 * finish(state, extra) after it. The time estimate uses the measured average per item.
 */
export function createStepReporter(options: StepReporterOptions) {
  const now = options.now ?? Date.now;
  const durations: number[] = [];
  let startedAt = 0;
  const progress: StepProgress = {
    kind: "step",
    done: 0,
    total: Math.max(0, options.total),
    failed: 0,
    current: null,
    recent: [],
    etaAt: null,
    updatedAt: new Date(now()).toISOString(),
  };

  const itemMs = () =>
    (durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : options.assumedItemMs) +
    (options.waitMs ?? 0);

  const emit = () => {
    const left = Math.max(0, progress.total - progress.done);
    progress.etaAt = left > 0 ? new Date(now() + left * itemMs()).toISOString() : null;
    progress.updatedAt = new Date(now()).toISOString();
    options.publish({ ...progress, recent: [...progress.recent] });
  };

  return {
    start(item: Omit<ActivityItem, "state">) {
      startedAt = now();
      progress.current = { ...item, state: "working" };
      emit();
    },
    finish(state: Exclude<ActivityItemState, "working">, extra: Pick<ActivityItem, "score" | "note"> = {}) {
      const current = progress.current;
      if (state !== "skipped" && startedAt) durations.push(now() - startedAt);
      startedAt = 0;
      progress.done += 1;
      if (state === "failed") progress.failed += 1;
      if (current) {
        progress.recent = [{ ...current, ...extra, state }, ...progress.recent].slice(0, RECENT_ITEMS);
      }
      progress.current = null;
      emit();
    },
    /** Count an item that was passed over without work (not listed in recent). */
    skip() {
      progress.done += 1;
      emit();
    },
    /** Stop early (e.g. after repeated failures): nothing more is expected. */
    stop() {
      progress.total = progress.done;
      progress.current = null;
      emit();
    },
    snapshot(): StepProgress {
      return { ...progress, recent: [...progress.recent] };
    },
  };
}
