"use client";

import { useEffect, useRef, useState } from "react";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import type { TailoredResult } from "@/lib/apply/actions";
import { isBeingWritten, type ResumeStage } from "@/lib/tailoring/stage";
import type { Job } from "@/types";

const ASK_AGAIN_MS = 3_000;

/**
 * Follows the resume that is written after a job is marked as interested. `saving` is true while
 * that mark is still on its way to the server.
 */
export function useResumeStatus(job: Job, saving: boolean, onReady: (resume: TailoredResult) => void): ResumeStage | null {
  const { markJobMutated } = useRealtimeJobs();
  const [known, setKnown] = useState<{ jobId: string; stage: ResumeStage | null } | null>(null);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  }, [onReady]);

  const jobId = job.job_id;
  const wanted = job.is_interested === true && !job.customized_resume_id && job.status === "new";

  useEffect(() => {
    if (!wanted || saving) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      let again = true;
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/resume-status`, { cache: "no-store" });
        if (left) return;
        if (res.ok) {
          const { stage, resume } = (await res.json()) as { stage: ResumeStage | null; resume: TailoredResult | null };
          if (left) return;
          setKnown({ jobId, stage: resume ? null : stage });
          if (resume) {
            markJobMutated(jobId);
            ready.current(resume);
            return;
          }
          again = isBeingWritten(stage);
          // This page shows it, so the general "a resume is ready" message isn't needed.
          if (again) markJobMutated(jobId);
        }
      } catch {
        // No connection for a moment: ask again.
      }
      if (again && !left) timer = setTimeout(ask, ASK_AGAIN_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
      setKnown(null);
    };
  }, [wanted, saving, jobId, markJobMutated]);

  if (!wanted) return null;
  return known?.jobId === jobId ? known.stage : saving ? "soon" : null;
}
