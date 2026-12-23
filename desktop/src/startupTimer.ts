/** Collects how long each part of a start took, for one line in server.log. */
export interface StartupTimer {
  /** Ends the current stage under this name; the next one starts now. */
  mark(stage: string): void;
  /** e.g. "23.0s: window 0.9s, server ready 10.2s" */
  summary(): string;
}

const seconds = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

export function createStartupTimer(startedAt: number): StartupTimer {
  const stages: string[] = [];
  let last = startedAt;
  return {
    mark(stage) {
      const now = Date.now();
      stages.push(`${stage} ${seconds(now - last)}`);
      last = now;
    },
    summary() {
      const total = seconds(Date.now() - startedAt);
      return stages.length ? `${total}: ${stages.join(", ")}` : total;
    },
  };
}
