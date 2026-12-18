"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { ArrowDown, Check, Copy, Search, X } from "lucide-react";
import { AutomationRun } from "@/types";
import { createClient } from "@/utils/supabase/client";
import { Spinner } from "@/components/setup/FirstRunParts";

/**
 * The raw worker log of one run, for troubleshooting (shown under "Technical details" in the
 * run report). Streams live output for runs started from Settings (SSE) and follows the saved
 * log through Supabase Realtime for everything else.
 */
export function RawRunLog({ run }: { run: AutomationRun }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [copied, setCopied] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

  // Live state
  const [liveLogs, setLiveLogs] = useState<string[]>(() => {
    if (run.log_output && run.log_output.trim().length > 0) {
      return run.log_output.split("\n");
    }
    return [];
  });
  const [isLive, setIsLive] = useState<boolean>(
    () => run.status === "running" || run.id.startsWith("live-")
  );
  const [liveStatus, setLiveStatus] = useState<string>(
    run.id.startsWith("live-") ? "running" : run.status
  );

  const terminalRef = useRef<HTMLDivElement>(null);
  const sseActiveRef = useRef<boolean>(false);
  const resolvedRunIdRef = useRef<string | null>(
    run.id.startsWith("live-") ? null : run.id
  );
  const liveStatusRef = useRef<string>(liveStatus);
  liveStatusRef.current = liveStatus;

  // Sync state whenever run prop changes
  useEffect(() => {
    if (run.log_output && run.log_output.trim().length > 0) {
      setLiveLogs(run.log_output.split("\n"));
    } else {
      setLiveLogs([]);
    }
    const live = run.status === "running" || run.id.startsWith("live-");
    setIsLive(live);
    setLiveStatus(run.id.startsWith("live-") ? "running" : run.status);
    sseActiveRef.current = false;
    resolvedRunIdRef.current = run.id.startsWith("live-") ? null : run.id;
  }, [run]);

  // Initial fetch for logs if empty (supports recently completed local runs)
  useEffect(() => {
    let isMounted = true;
    if (!isLive && liveLogs.length === 0) {
      fetch(
        `/api/system/trigger-workflow?workflow_id=${encodeURIComponent(
          run.workflow_id
        )}&logs=true`
      )
        .then((res) => res.json())
        .then((data) => {
          if (
            isMounted &&
            data.success &&
            Array.isArray(data.logs) &&
            data.logs.length > 0
          ) {
            setLiveLogs(data.logs);
            if (data.isRunning === false && !run.status) {
              setLiveStatus("success");
              setIsLive(false);
            }
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [isLive, run.workflow_id, liveLogs.length, run.status]);

  // Stream live local stdout via SSE + sync DB telemetry via Supabase Realtime (zero polling)
  useEffect(() => {
    if (!isLive) return;

    let isMounted = true;
    const runStartMs = new Date(run.started_at).getTime();

    const matchesTargetRun = (candidate: AutomationRun): boolean => {
      if (resolvedRunIdRef.current) {
        return candidate.id === resolvedRunIdRef.current;
      }
      const candidateStartMs = new Date(candidate.started_at).getTime();
      const isMatch =
        isNaN(candidateStartMs) ||
        isNaN(runStartMs) ||
        candidateStartMs >= runStartMs - 10000;
      if (isMatch && candidate.id) {
        resolvedRunIdRef.current = candidate.id;
      }
      return isMatch;
    };

    const applyTelemetryRow = (row: AutomationRun) => {
      if (!isMounted || !matchesTargetRun(row)) return;
      if (row.status) setLiveStatus(row.status);

      // Only adopt DB log_output when local SSE isn't actively streaming fresher line-by-line stdout
      if (!sseActiveRef.current && row.log_output && row.log_output.trim().length > 0) {
        setLiveLogs(row.log_output.split("\n"));
      }

      if (row.status && row.status !== "running" && !sseActiveRef.current) {
        setIsLive(false);
      }
    };

    // 1. One-time catch-up fetch in case DB state already changed before subscription mounted
    const fetchLatestOnce = async () => {
      try {
        const res = await fetch(
          `/api/system/automation-runs?workflow_id=${encodeURIComponent(run.workflow_id)}&limit=1`
        );
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && json.success && Array.isArray(json.runs) && json.runs.length > 0) {
          applyTelemetryRow(json.runs[0] as AutomationRun);
        }
      } catch {
        // Non-fatal catch-up failure
      }
    };
    fetchLatestOnce();

    // 2. Local stdout SSE stream (for web-triggered local runs)
    let eventSource: EventSource | null = null;
    const shouldTryLocalSse = run.id.startsWith("live-") || run.trigger_type === "local_web";

    if (shouldTryLocalSse && typeof EventSource !== "undefined") {
      eventSource = new EventSource(
        `/api/system/trigger-workflow?workflow_id=${encodeURIComponent(run.workflow_id)}&stream=true`
      );

      eventSource.onmessage = (event) => {
        if (!isMounted) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === "init") {
            if (data.isRunning) {
              sseActiveRef.current = true;
              if (Array.isArray(data.logs) && data.logs.length > 0) {
                setLiveLogs(data.logs);
              }
            } else {
              sseActiveRef.current = false;
              if (Array.isArray(data.logs) && data.logs.length > 0) {
                setLiveLogs((prev) => (prev.length === 0 ? data.logs : prev));
              }
              eventSource?.close();
            }
          } else if (data.type === "log" && typeof data.line === "string") {
            sseActiveRef.current = true;
            setLiveLogs((prev) => (prev.length < 2500 ? [...prev, data.line] : prev));
          } else if (data.type === "exit") {
            sseActiveRef.current = false;
            eventSource?.close();
            if (liveStatusRef.current === "running") {
              setLiveStatus(
                data.exit_code === 0
                  ? "success"
                  : data.exit_code === null || data.exit_code === 130
                  ? "stopped"
                  : "failed"
              );
            }
            // Final one-shot sync to pick up exact warning status, summary & metrics
            fetchLatestOnce().finally(() => {
              if (isMounted) setIsLive(false);
            });
          }
        } catch {
          // Ignore malformed SSE frame
        }
      };

      eventSource.onerror = () => {
        sseActiveRef.current = false;
        eventSource?.close();
      };
    }

    // 3. Supabase Realtime subscription on automation_runs for metrics, summary, status & cloud/CLI logs
    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    try {
      supabase = createClient();
      channel = supabase
        .channel(`jobtrack-realtime-run-${run.workflow_id}-${Date.now()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "automation_runs",
            filter: `workflow_id=eq.${run.workflow_id}`,
          },
          (payload) => {
            if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
              applyTelemetryRow(payload.new as AutomationRun);
            }
          }
        )
        .subscribe();
    } catch {
      // Fail soft if browser Supabase client is unavailable
    }

    return () => {
      isMounted = false;
      sseActiveRef.current = false;
      eventSource?.close();
      if (channel && supabase) {
        channel.unsubscribe();
        supabase.removeChannel(channel);
      }
    };
  }, [isLive, run.id, run.workflow_id, run.started_at, run.trigger_type]);

  // Follow new output inside the log box only (never scroll the surrounding panel)
  useEffect(() => {
    const box = terminalRef.current;
    if (autoScroll && box) box.scrollTop = box.scrollHeight;
  }, [liveLogs.length, autoScroll]);

  const filteredLogs = useMemo<string[]>(() => {
    if (liveLogs.length === 0) return [];
    if (!searchTerm.trim()) return liveLogs;
    const lower = searchTerm.toLowerCase();
    return liveLogs.filter((l: string) => l.toLowerCase().includes(lower));
  }, [liveLogs, searchTerm]);

  const handleCopy = async () => {
    try {
      const fullText = liveLogs.join("\n") || "No logs available.";
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy logs:", err);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {filteredLogs.length} {filteredLogs.length === 1 ? "line" : "lines"}
          {isLive && <span className="ml-1.5 text-primary">· live</span>}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoScroll(!autoScroll)}
            aria-pressed={autoScroll}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
              autoScroll
                ? "border-primary-border bg-primary-soft text-primary-soft-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-surface-raised"
            }`}
            title="Follow new output"
          >
            <ArrowDown className="size-3" aria-hidden /> Follow
          </button>
          <label className="relative">
            <span className="sr-only">Filter log lines</span>
            <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-subtle-foreground" aria-hidden />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter"
              className="w-28 rounded-lg border border-border bg-card py-1 pr-6 pl-7 text-[11px] text-foreground-secondary placeholder-subtle-foreground focus:border-primary focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear filter"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 text-subtle-foreground hover:text-foreground-secondary"
              >
                <X className="size-3" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised"
          >
            {copied ? <Check className="size-3 text-success" aria-hidden /> : <Copy className="size-3" aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      {/* Terminal viewport: always dark (.dark scope), in both themes */}
      <div
        ref={terminalRef}
        className="dark max-h-80 min-h-40 overflow-y-auto overscroll-contain rounded-xl border border-border bg-background p-3 font-mono text-[11px] leading-relaxed text-foreground-secondary select-text custom-scrollbar"
      >
        {filteredLogs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
            {searchTerm ? (
              "No lines match this filter."
            ) : isLive ? (
              <>
                <Spinner className="size-4 text-primary" /> Waiting for output…
              </>
            ) : (
              "No log was saved for this run."
            )}
          </div>
        ) : (
          filteredLogs.map((line: string, idx: number) => {
            let lineClass = "text-foreground-secondary";
            if (line.includes("[ERROR]") || line.includes("✗") || line.includes("Fatal error") || line.includes("[stderr]")) {
              lineClass = "text-danger font-semibold";
            } else if (line.includes("[WARN]") || line.includes("⚠") || line.includes("429")) {
              lineClass = "text-warning-soft-foreground";
            } else if (line.includes("✓") || line.includes("[SUCCESS]")) {
              lineClass = "text-success";
            } else if (line.startsWith("===") || line.startsWith("---")) {
              lineClass = "text-muted-foreground";
            }
            return (
              <div key={idx} className={`rounded px-1 py-0.5 whitespace-pre-wrap ${lineClass}`}>
                {line}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
