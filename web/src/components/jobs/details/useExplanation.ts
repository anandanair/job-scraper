"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { needsExplanation } from "@/lib/scoring/explained";
import type { Job, ScoreBreakdown } from "@/types";

/** How long a job is on screen before it is explained, so going quickly through a list costs nothing. */
const LOOKING_MS = 1_000;

export interface Explanation {
  state: "none" | "writing" | "failed";
  /** Why it failed, in plain words. */
  error: string | null;
  retry: () => void;
}

/** Has the main AI explain a job's score once the job is open. The result is saved with the job. */
export function useExplanation(job: Job, onExplained: (breakdown: ScoreBreakdown) => void): Explanation {
  const { markJobMutated } = useRealtimeJobs();
  const [error, setError] = useState<string | null>(null);
  const done = useRef(onExplained);
  useEffect(() => {
    done.current = onExplained;
  }, [onExplained]);
  const missing = needsExplanation(job);
  const jobId = job.job_id;

  useEffect(() => {
    if (!missing || error) return;
    let left = false;
    const timer = setTimeout(async () => {
      markJobMutated(jobId);
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/explain`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.score_breakdown) throw new Error(data.error || "Your AI couldn't write this. Try again.");
        markJobMutated(jobId);
        if (!left) done.current(data.score_breakdown);
      } catch (err) {
        if (!left) setError(err instanceof TypeError ? "Shortlisted can't be reached. Try again." : (err as Error).message);
      }
    }, LOOKING_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [missing, error, jobId, markJobMutated]);

  const retry = useCallback(() => setError(null), []);
  return { state: !missing ? "none" : error ? "failed" : "writing", error, retry };
}
