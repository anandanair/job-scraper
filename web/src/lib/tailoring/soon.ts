import type { SupabaseClient } from "@supabase/supabase-js";
import { isServerlessEnvironment } from "@/lib/system/local-scheduler";
import { resumesLeftToday, tailorJob } from "./tailor-job";

/** Time to undo "Interested" before the AI starts writing. */
export const UNDO_MS = 10_000;

// On globalThis so every route shares the same line.
const shared = globalThis as unknown as { shortlistedTailoring?: { waiting: Set<string>; last: Promise<void> } };

/**
 * Tailors a resume for a job the user just marked as interested, one job at a time. What doesn't
 * happen here (daily limit reached, the AI failed, the app was closed) is done in a later visit.
 */
export function tailorSoon(supabase: SupabaseClient, jobId: string): void {
  if (isServerlessEnvironment()) return;
  const line = (shared.shortlistedTailoring ??= { waiting: new Set(), last: Promise.resolve() });
  if (line.waiting.has(jobId)) return;
  line.waiting.add(jobId);
  const timer = setTimeout(() => {
    line.last = line.last.then(async () => {
      line.waiting.delete(jobId);
      try {
        if ((await resumesLeftToday(supabase)).left > 0) await tailorJob(supabase, jobId, { onlyIfWaiting: true });
      } catch (err) {
        console.warn(`[Tailoring] ${jobId} waits for the next visit:`, (err as Error).message);
      }
    });
  }, UNDO_MS);
  timer.unref?.();
}
