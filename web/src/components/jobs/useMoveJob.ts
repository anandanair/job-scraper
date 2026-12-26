"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { moveJob, type JobMove } from "@/lib/jobs/maybe";
import { updateRememberedJob } from "@/lib/jobs-list-memory";
import type { Job } from "@/types";

/** Moves a job between the list and Maybe, with Undo. `onMoved` also runs when it is undone. */
export function useMoveJob(onMoved: (job: Job) => void) {
  const { markJobMutated } = useRealtimeJobs();
  const [moving, setMoving] = useState(false);

  const save = useCallback(
    async (job: Job, to: JobMove, before?: Job) => {
      markJobMutated(job.job_id);
      const moved = { ...job, ...(await moveJob(job.job_id, to, before)) };
      markJobMutated(job.job_id);
      updateRememberedJob(job.job_id, moved);
      onMoved(moved);
      return moved;
    },
    [markJobMutated, onMoved],
  );

  /** Says where the job went. Also for a job that moved because the user is interested in it. */
  const announce = useCallback(
    (before: Job, to: JobMove, text?: { title: string; description?: string; see?: () => void }) => {
      toast.success(text?.title ?? (to === "list" ? "Added to Matches" : "Moved to Maybe"), {
        description: text?.description,
        action: {
          label: "Undo",
          onClick: () => void save(before, to === "list" ? "maybe" : "list", before).catch(() => toast.error("Couldn't undo that. Check your connection and try again.")),
        },
        cancel: text?.see && { label: "See it", onClick: text.see },
        duration: 8000,
      });
    },
    [save],
  );

  const move = useCallback(
    async (job: Job, to: JobMove) => {
      setMoving(true);
      try {
        await save(job, to);
        announce(job, to);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't move that job. Try again.");
      } finally {
        setMoving(false);
      }
    },
    [save, announce],
  );

  return { move, moving, announce };
}
