"use client";

import React, { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { RunReport } from "@/lib/activity/runReport";
import type { FunnelReason, FunnelSource, RunFunnelScores } from "@/lib/activity/searchFunnel";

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

function ReasonRow({ reason }: { reason: FunnelReason }) {
  return (
    <li className="space-y-0.5 py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground-secondary">{reason.label}</span>
        <span className="tabular-nums font-semibold text-foreground">{reason.count.toLocaleString()}</span>
      </div>
      {reason.examples.length > 0 && (
        <p className="truncate text-xs text-muted-foreground">e.g. {reason.examples.map((e) => `"${e}"`).join(", ")}</p>
      )}
    </li>
  );
}

function SourceCard({ source, scores }: { source: FunnelSource; scores?: RunFunnelScores }) {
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
              <ReasonRow key={r.code} reason={r} />
            ))}
          </ul>
        </details>
      )}
    </li>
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
      <ul className="space-y-2">
        {funnel.sources.map((s) => (
          <SourceCard key={s.source} source={s} scores={scores?.find((x) => x.source === s.source)} />
        ))}
      </ul>
    </section>
  );
}
