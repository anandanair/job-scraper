"use client";

import { useEffect, useRef, useState } from "react";
import { fetchApplyStatus } from "@/lib/apply/actions";
import { isBeingWritten, type ResumeStage } from "@/lib/tailoring/stage";
import type { Job } from "@/types";

const ASK_AGAIN_MS = 5_000;
/** The route answers for this many jobs at once. */
const MOST = 20;

/** How the resumes of liked jobs are coming along, for the list. A job that isn't in it isn't known yet. */
export function useResumeStages(jobs: Job[], onReady: (job: Job) => void): Map<string, ResumeStage | null> {
  const [stages, setStages] = useState<Map<string, ResumeStage | null>>(new Map());
  const latest = useRef({ jobs, onReady });
  useEffect(() => {
    latest.current = { jobs, onReady };
  });

  const waiting = jobs
    .filter((job) => job.is_interested === true && !job.customized_resume_id && job.status === "new")
    .slice(0, MOST)
    .map((job) => job.job_id)
    .join("\n");

  useEffect(() => {
    if (!waiting) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      let again = true;
      try {
        const found = await fetchApplyStatus(waiting.split("\n"));
        if (left) return;
        setStages(new Map(found.map((s) => [s.job_id, s.resume_stage ?? null])));
        for (const { job_id, customized_resume_id } of found) {
          const job = customized_resume_id && latest.current.jobs.find((j) => j.job_id === job_id);
          if (job) latest.current.onReady({ ...job, customized_resume_id });
        }
        again = found.some((s) => !s.customized_resume_id && isBeingWritten(s.resume_stage ?? null));
      } catch {
        // No connection for a moment: ask again.
      }
      if (again && !left) timer = setTimeout(ask, ASK_AGAIN_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  return stages;
}
