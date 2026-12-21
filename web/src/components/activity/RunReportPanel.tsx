"use client";

import React, { useEffect, useState } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { RunReport } from "@/lib/activity/runReport";
import type { AutomationRun } from "@/types";
import { RawRunLog } from "@/components/settings/RawRunLog";
import { Spinner } from "@/components/setup/FirstRunParts";
import { RUN_SHEET_CLASS, RunItems, RunNotes, RunSites, RunStatusCard } from "./RunParts";
import { RunSearchFunnel } from "./RunSearchFunnel";

/** Which run to show: a known id, or "the next run of this task since then" (just started). */
export type RunTarget = { runId: string } | { workflowId: string; since: string };

const RUNNING_POLL_MS = 3_000;
/** How long to wait for a just-started task to show up before saying so. */
const WAIT_FOR_START_MS = 60_000;

function targetUrl(target: RunTarget): string {
  return "runId" in target
    ? `/api/activity/run?id=${encodeURIComponent(target.runId)}`
    : `/api/activity/run?workflow_id=${encodeURIComponent(target.workflowId)}&since=${encodeURIComponent(target.since)}`;
}

function formatStarted(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A friendly report of one run, in the right-side panel. Updates live while the run is going. */
export function RunReportPanel({ target, onClose }: { target: RunTarget | null; onClose: () => void }) {
  const url = target ? targetUrl(target) : null;
  return (
    <Sheet open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className={RUN_SHEET_CLASS}>
        {/* Keyed by run, so switching runs starts with fresh state */}
        {url && <RunReportBody key={url} url={url} />}
      </SheetContent>
    </Sheet>
  );
}

function RunReportBody({ url }: { url: string }) {
  const [data, setData] = useState<{ run: AutomationRun; report: RunReport } | null>(null);
  const [missing, setMissing] = useState(false);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startedWaiting = Date.now();

    const load = async () => {
      let keepPolling = true;
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!alive) return;
        if (json?.run && json?.report) {
          setData({ run: json.run, report: json.report });
          keepPolling = json.report.status === "running";
        } else if (Date.now() - startedWaiting > WAIT_FOR_START_MS) {
          setMissing(true);
          keepPolling = false;
        }
      } catch {
        // try again on the next tick
      }
      if (alive && keepPolling) timer = setTimeout(load, RUNNING_POLL_MS);
    };
    void load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [url]);

  const report = data?.report ?? null;
  const run = data?.run ?? null;
  const errors = Array.isArray(run?.errors_list) ? run!.errors_list : [];

  return (
    <>
        <SheetHeader className="border-b border-border/70 px-5 py-4">
          <SheetTitle className="text-base font-semibold">{report?.title ?? "Run report"}</SheetTitle>
          <SheetDescription>
            {report ? `${report.trigger} · started ${formatStarted(report.startedAt)}` : "Loading…"}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
          {!report || !run ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-muted-foreground">
              {missing ? (
                <p className="max-w-xs text-pretty">This run hasn&apos;t started yet. It shows up in Run history once it does.</p>
              ) : (
                <>
                  <Spinner className="size-5 text-primary" />
                  <p>Getting the details…</p>
                </>
              )}
            </div>
          ) : (
            <>
              <RunStatusCard report={report} />
              <RunNotes notes={report.notes} />
              <RunSites report={report} />
              <RunSearchFunnel report={report} />
              <RunItems report={report} />

              <details
                className="group rounded-2xl border border-border/70 bg-card"
                onToggle={(e) => setShowLog((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground-secondary [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                  Technical details
                  <span className="ml-auto text-xs font-normal text-muted-foreground">For troubleshooting</span>
                </summary>
                <div className="space-y-4 border-t border-border/70 px-4 py-4">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">Task</dt>
                    <dd className="font-mono text-foreground-secondary">{run.workflow_id}</dd>
                    <dt className="text-muted-foreground">Run</dt>
                    <dd className="truncate font-mono text-foreground-secondary">{run.id}</dd>
                    <dt className="text-muted-foreground">Warnings</dt>
                    <dd className="tabular-nums text-foreground-secondary">{run.warning_count ?? 0}</dd>
                    <dt className="text-muted-foreground">Errors</dt>
                    <dd className="tabular-nums text-foreground-secondary">{run.error_count ?? 0}</dd>
                  </dl>
                  {run.github_run_url && (
                    <a
                      href={run.github_run_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Open in GitHub Actions <ExternalLink className="size-3" aria-hidden />
                    </a>
                  )}
                  {errors.length > 0 && (
                    <ul className="space-y-1 rounded-xl bg-muted/60 p-3 font-mono text-[11px] text-foreground-secondary">
                      {errors.slice(0, 20).map((e, i) => (
                        <li key={i} className="break-words">
                          {String(e)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {/* Mounted only when opened: the log streams and subscribes while visible. */}
                  {showLog && <RawRunLog run={run} />}
                </div>
              </details>
            </>
          )}
        </div>
    </>
  );
}
