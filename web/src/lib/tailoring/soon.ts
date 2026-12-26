import type { SupabaseClient } from "@supabase/supabase-js";
import { isServerlessEnvironment } from "@/lib/system/local-scheduler";
import { resumesLeftToday, tailorJob } from "./tailor-job";
import type { ResumeStage } from "./stage";

/** Time to undo "Interested" before the AI starts writing. */
export const UNDO_MS = 10_000;

// On globalThis so every route shares the same line.
const shared = globalThis as unknown as { shortlistedTailoring?: { stages: Map<string, ResumeStage>; last: Promise<void> } };

/** Where the resume of a job stands that was just marked as interested, or null when nothing is going on. */
export const resumeStage = (jobId: string): ResumeStage | null => shared.shortlistedTailoring?.stages.get(jobId) ?? null;

/**
 * Tailors a resume for a job the user just marked as interested, one job at a time. What doesn't
 * happen here (daily limit reached, the AI failed, the app was closed) is done in a later visit.
 */
export function tailorSoon(supabase: SupabaseClient, jobId: string): void {
  if (isServerlessEnvironment()) return;
  const line = (shared.shortlistedTailoring ??= { stages: new Map(), last: Promise.resolve() });
  const now = line.stages.get(jobId);
  if (now === "soon" || now === "writing") return;
  line.stages.set(jobId, "soon");
  const timer = setTimeout(() => {
    line.last = line.last.then(async () => {
      try {
        if ((await resumesLeftToday(supabase)).left <= 0) {
          line.stages.set(jobId, "limit");
          return;
        }
        line.stages.set(jobId, "writing");
        await tailorJob(supabase, jobId, { onlyIfWaiting: true });
        line.stages.delete(jobId);
      } catch (err) {
        line.stages.set(jobId, "failed");
        console.warn(`[Tailoring] ${jobId} waits for the next visit:`, (err as Error).message);
      }
    });
  }, UNDO_MS);
  timer.unref?.();
}
