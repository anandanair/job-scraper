import { Loader2, RefreshCw } from "lucide-react";
import type { Explanation } from "@/components/jobs/details/useExplanation";

/** Shows that the main AI is writing about this job, or why it couldn't. */
export default function ExplanationNote({ explanation, large = false, className = "" }: { explanation: Explanation; large?: boolean; className?: string }) {
  if (explanation.state === "none") return null;
  const text = large ? "text-base" : "text-[11px]";
  if (explanation.state === "writing") {
    return (
      <p role="status" className={`flex items-center gap-2 text-muted-foreground ${text} ${className}`}>
        <Loader2 className={`shrink-0 animate-spin ${large ? "size-4" : "size-3.5"}`} aria-hidden />
        Reading the post to explain this score…
      </p>
    );
  }
  return (
    <div role="alert" className={`rounded-xl bg-muted/60 p-3 text-foreground-secondary ${text} ${className}`}>
      <p>The score is ready, but the explanation isn&apos;t. {explanation.error}</p>
      <button
        type="button"
        onClick={explanation.retry}
        className={`mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 font-semibold text-foreground hover:bg-surface-raised cursor-pointer ${large ? "h-11" : "h-7"}`}
      >
        <RefreshCw className="size-3.5" aria-hidden /> Try again
      </button>
    </div>
  );
}
