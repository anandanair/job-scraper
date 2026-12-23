"use client";

import React from "react";
import { AlertTriangle, Copy, ExternalLink, LifeBuoy } from "lucide-react";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import { buildShareText, isWeakSearch, shareIssueUrl, type SearchPerformance } from "@/lib/sightings/performance";
import { card, cardHint, cardTitle, pillLink } from "./ui";

const fmt = (n: number) => n.toLocaleString();

/** How each search did over the last 30 days, with an opt-in anonymous share. */
export default function SearchPerformanceCard({ perf }: { perf: SearchPerformance }) {
  const { searches, totals, checks } = perf;
  const weak = searches.filter(isWeakSearch).length;

  const copy = async () => {
    if (await copyToClipboard(buildShareText(perf))) {
      toast.success("Copied. No job titles, companies or resume details are included.");
    } else {
      toast.error("Couldn't copy to the clipboard.");
    }
  };

  return (
    <section className={`${card} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={cardTitle}>How your searches did</h2>
          <p className={`${cardHint} mt-0.5`}>
            Last {perf.days} days: {fmt(totals.listings)} listings seen, {fmt(totals.scored)} jobs scored, {fmt(totals.good)} good
            matches
          </p>
        </div>
        {searches.length > 0 && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button type="button" onClick={() => void copy()} className={`${pillLink} cursor-pointer`}>
              <Copy className="size-3.5" aria-hidden /> Copy my search stats
            </button>
            <a href={shareIssueUrl(buildShareText(perf))} target="_blank" rel="noreferrer" className={pillLink}>
              Share on GitHub <ExternalLink className="size-3" aria-hidden />
            </a>
          </div>
        )}
      </div>

      {searches.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Stats show up here after your next search.</p>
      ) : (
        <>
          {weak > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {weak === 1 ? "1 search hasn't" : `${weak} searches haven't`} found a good match yet. Try other search terms in
              Settings.
            </p>
          )}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-left text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
                  <th className="py-2 pr-3 font-semibold">Search</th>
                  <th className="py-2 pr-3 text-right font-semibold">Seen</th>
                  <th className="py-2 pr-3 text-right font-semibold">Scored</th>
                  <th className="py-2 pr-3 text-right font-semibold">Good</th>
                  <th className="py-2 text-right font-semibold">Good rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {searches.map((s) => (
                  <tr key={`${s.source}\u0000${s.query}`}>
                    <td className="max-w-0 py-2 pr-3">
                      <span className="flex items-center gap-1.5">
                        {isWeakSearch(s) && <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-label="No good matches yet" />}
                        <span className="truncate font-medium text-foreground">{s.query || "Company job boards"}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground">{s.sourceLabel}</span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-foreground-secondary">{fmt(s.seen)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-foreground-secondary">{fmt(s.scored)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums font-semibold text-foreground">{fmt(s.good)}</td>
                    <td className="py-2 text-right tabular-nums text-foreground-secondary">
                      {s.goodRate === null ? "–" : `${s.goodRate}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {checks.checked + checks.manualChecked > 0 && (
            <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
              <LifeBuoy className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
              Checks of skipped jobs: {fmt(checks.checked + checks.manualChecked)} scored,{" "}
              {fmt(checks.rescued + checks.manualRescued)} turned out to be good matches.
            </p>
          )}
        </>
      )}
    </section>
  );
}
