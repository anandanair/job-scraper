"use client";

import { StatusHistoryEntry } from "@/types";
import { getStatusMeta, formatDateTime } from "@/lib/applied-status";
import { History } from "lucide-react";

export default function StatusTimeline({
  history,
}: {
  history: StatusHistoryEntry[];
}) {
  if (history.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-muted/60 p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <History className="h-3.5 w-3.5" />
        Timeline
      </div>
      <ol className="space-y-0">
        {history.map((entry, idx) => {
          const meta = getStatusMeta(entry.to);
          const isLast = idx === history.length - 1;
          return (
            <li key={`${entry.at}-${idx}`} className="relative flex gap-3 pb-3 last:pb-0">
              {/* Connector line */}
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute left-[5px] top-4 h-full w-px bg-border"
                />
              )}
              <span
                className={`relative mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-border ${meta.dotClass}`}
              />
              <div className="min-w-0">
                <p className="text-sm text-foreground-secondary">
                  <span className="font-medium">{meta.label}</span>
                  {entry.note && (
                    <span className="text-muted-foreground"> — {entry.note}</span>
                  )}
                </p>
                <p className="text-xs text-subtle-foreground">
                  {formatDateTime(entry.at)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
