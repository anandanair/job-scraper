import { ListPlus, Loader2, Scale } from "lucide-react";
import { isMaybe, leavesText, limitDisagreement, type JobMove } from "@/lib/jobs/maybe";
import type { Job } from "@/types";

/** Why a job is in Maybe, or that the main AI read the post differently, with the button to move it. */
export default function MoveCard({ job, moving, onMove, large = false }: { job: Job; moving: boolean; onMove: (to: JobMove) => void; large?: boolean }) {
  const disagreement = limitDisagreement(job);
  const maybe = isMaybe(job);
  if (!maybe && !disagreement) return null;
  const to: JobMove = maybe ? "list" : "maybe";
  const quote = job.score_breakdown?.limits?.find((l) => l.limit === disagreement?.limit)?.quote;

  return (
    <section
      className={`rounded-2xl border border-border/70 bg-card text-foreground-secondary ${large ? "p-4 text-base leading-snug" : "p-4 text-xs leading-relaxed shadow-xs"}`}
    >
      <h2 className={`flex items-center gap-1.5 font-semibold text-foreground ${large ? "text-base" : "text-sm"}`}>
        {disagreement && <Scale className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
        {maybe ? "This job is in Maybe" : "This job may belong in Maybe"}
      </h2>
      {maybe && <p className="mt-1">{[job.maybe_reason, leavesText(job)].filter(Boolean).join(" · ")}</p>}
      {disagreement && (
        <p className="mt-1 break-words">
          {maybe
            ? `The quick check thought it breaks “${disagreement.limit}”. Your main AI read the post and found no line that says so.`
            : `The quick check missed that it breaks “${disagreement.limit}”.${quote ? ` The post says: “${quote}”` : ""}`}
        </p>
      )}
      <button
        type="button"
        onClick={() => onMove(to)}
        disabled={moving}
        className={`mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card font-semibold text-foreground hover:bg-surface-raised disabled:opacity-60 cursor-pointer ${
          large ? "h-12 px-5 text-base" : "h-8 px-3.5 text-xs"
        }`}
      >
        {moving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ListPlus className="size-3.5" aria-hidden />}
        {to === "list" ? "Add to my list" : "Move to Maybe"}
      </button>
    </section>
  );
}
