"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, LifeBuoy } from "lucide-react";
import type { RunReport } from "@/lib/activity/runReport";
import type { FunnelReason, FunnelSource, RunFunnelScores, SpotCheckView } from "@/lib/activity/searchFunnel";
import { SkippedJobsList } from "./SkippedJobsList";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Scored / good counts for the run, read once it has finished (scoring adds to them later). */
function useRunScores(runId: string, enabled: boolean): RunFunnelScores[] | null {
  const [scores, setScores] = useState<RunFunnelScores[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`/api/activity/run/funnel?id=${encodeURIComponent(runId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (alive && Array.isArray(json?.sources)) setScores(json.sources);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [runId, enabled]);
  return scores;
}

function ReasonRow({ reason, runId, source }: { reason: FunnelReason; runId: string; source: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-0.5 py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground-secondary">{reason.label}</span>
        <span className="flex items-baseline gap-3">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="text-xs font-semibold text-primary hover:underline"
          >
            {open ? "Hide jobs" : "See jobs"}
          </button>
          <span className="tabular-nums font-semibold text-foreground">{reason.count.toLocaleString()}</span>
        </span>
      </div>
      {open ? (
        <SkippedJobsList runId={runId} source={source} reason={reason.code} />
      ) : (
        reason.examples.length > 0 && (
          <p className="truncate text-xs text-muted-foreground">e.g. {reason.examples.map((e) => `"${e}"`).join(", ")}</p>
        )
      )}
    </li>
  );
}

function SourceCard({ source, scores, runId }: { source: FunnelSource; scores?: RunFunnelScores; runId: string }) {
  const parts = [
    `${plural(source.saved, "new job", "new jobs")}`,
    source.known ? `${source.known.toLocaleString()} already saved` : null,
    source.skipped ? `${source.skipped.toLocaleString()} skipped` : null,
    source.remembered ? `${source.remembered.toLocaleString()} skipped before` : null,
  ].filter(Boolean);
  return (
    <li className="rounded-2xl border border-border/70 bg-card">
      <div className="space-y-1 px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold text-foreground">{source.label}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{plural(source.seen, "listing", "listings")}</span>
        </div>
        <p className="text-xs text-muted-foreground">{parts.join(" · ")}</p>
        {scores && scores.scored > 0 && (
          <p className="text-xs text-foreground-secondary">
            {plural(scores.scored, "job", "jobs")} scored, {plural(scores.good, "good match", "good matches")}
          </p>
        )}
      </div>
      {source.reasons.length > 0 && (
        <details className="group border-t border-border/70">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2 text-xs font-semibold text-foreground-secondary [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
            Why jobs were skipped
          </summary>
          <ul className="divide-y divide-border/60 px-4 pb-2">
            {source.reasons.map((r) => (
              <ReasonRow key={r.code} reason={r} runId={runId} source={source.source} />
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function SpotCheckCard({ check }: { check: SpotCheckView }) {
  const line =
    check.rescued > 0
      ? `We scored ${plural(check.checked, "skipped job", "skipped jobs")} to check our filters. ${plural(check.rescued, "was a good match and was", "were good matches and were")} added.`
      : `We scored ${plural(check.checked, "skipped job", "skipped jobs")} to check our filters. None was a good match.`;
  return (
    <div className="space-y-2 rounded-2xl border border-border/70 bg-card px-4 py-3">
      <p className="flex items-start gap-2 text-sm text-foreground-secondary">
        <LifeBuoy className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span className="text-pretty">
          {check.skipped
            ? `We didn't check any skipped jobs this time: ${check.skipped}.`
            : check.checked > 0
              ? line
              : "We couldn't read the skipped jobs we picked to check this time."}
        </span>
      </p>
      {check.rescuedJobs.length > 0 && (
        <ul className="space-y-1">
          {check.rescuedJobs.map((j) => (
            <li key={j.jobId}>
              <Link
                href={`/jobs/${encodeURIComponent(j.jobId)}`}
                className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-1 text-sm hover:bg-muted/60"
              >
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-foreground">{j.title}</span>
                  {j.company && <span className="text-muted-foreground"> · {j.company}</span>}
                  {j.reason && <span className="text-muted-foreground"> · Skipped: {j.reason}</span>}
                </span>
                <span className="shrink-0 tabular-nums font-semibold text-foreground">{j.score}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "How we searched": what each site showed us, what we kept, and why the rest was skipped. */
export function RunSearchFunnel({ report }: { report: RunReport }) {
  const funnel = report.searchFunnel;
  const scores = useRunScores(report.runId, Boolean(funnel) && report.status !== "running");
  if (!funnel) return null;

  const t = funnel.totals;
  const scored = scores?.reduce((sum, s) => sum + s.scored, 0) ?? 0;
  const good = scores?.reduce((sum, s) => sum + s.good, 0) ?? 0;

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">How we searched</h3>
      <p className="text-sm text-muted-foreground text-pretty">
        Looked at {plural(t.seen, "listing", "listings")}: {t.saved.toLocaleString()} new, {t.known.toLocaleString()} already
        saved, {t.skipped.toLocaleString()} skipped
        {t.remembered ? ` and ${t.remembered.toLocaleString()} skipped on an earlier run` : ""}.
        {scored > 0 && ` So far ${plural(scored, "job", "jobs")} from this run ${scored === 1 ? "is" : "are"} scored and ${plural(good, "is a good match", "are good matches")}.`}
      </p>
      {report.spotCheck && <SpotCheckCard check={report.spotCheck} />}
      <ul className="space-y-2">
        {funnel.sources.map((s) => (
          <SourceCard key={s.source} source={s} runId={report.runId} scores={scores?.find((x) => x.source === s.source)} />
        ))}
      </ul>
    </section>
  );
}
