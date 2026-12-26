import { Loader2, RefreshCw } from "lucide-react";
import type { Explanation } from "@/components/jobs/details/useExplanation";

/** Shows that the main AI is writing about this job, where the text will appear, or why it couldn't. */
export default function ExplanationNote({ explanation, large = false, className = "" }: { explanation: Explanation; large?: boolean; className?: string }) {
  if (explanation.state === "none") return null;
  const text = large ? "text-base" : "text-xs";
  if (explanation.state === "writing") {
    return (
      <div role="status" className={`rounded-xl border border-primary-border bg-primary-soft/50 p-3 ${text} ${className}`}>
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <Loader2 className={`shrink-0 animate-spin text-primary ${large ? "size-5" : "size-4"}`} aria-hidden />
          Explaining this score…
        </p>
        <p className={`mt-1 text-foreground-secondary ${large ? "text-sm" : "text-[11px]"}`}>
          The AI is reading the job post. What fits, what&apos;s missing and a tip appear here soon.
        </p>
        <div className="mt-2.5 space-y-1.5 motion-safe:animate-pulse" aria-hidden>
          <span className="block h-2 w-full rounded-full bg-primary/15" />
          <span className="block h-2 w-5/6 rounded-full bg-primary/15" />
          <span className="block h-2 w-2/3 rounded-full bg-primary/15" />
        </div>
      </div>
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
