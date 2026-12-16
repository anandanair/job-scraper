"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  X,
  Copy,
  Check,
  Search,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Terminal,
  Layers,
  ArrowDown,
  RefreshCw,
  Square,
} from "lucide-react";
import { AutomationRun } from "@/types";
import { createClient } from "@/utils/supabase/client";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogSubHeader,
  type DialogTone,
} from "@/components/ui/app-dialog";

interface ExecutionLogModalProps {
  run: AutomationRun;
  onClose: () => void;
}

export function ExecutionLogModal({ run, onClose }: ExecutionLogModalProps) {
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
  const [liveSummary, setLiveSummary] = useState<string | undefined>(
    run.summary || undefined
  );
  const [liveMetrics, setLiveMetrics] = useState<Record<string, any>>(
    run.metrics || {}
  );
  const [durationSeconds, setDurationSeconds] = useState<number | null>(
    run.duration_seconds ?? null
  );

  const terminalEndRef = useRef<HTMLDivElement>(null);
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
    setLiveSummary(run.summary || undefined);
    setLiveMetrics(run.metrics || {});
    setDurationSeconds(run.duration_seconds ?? null);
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
      if (row.summary) setLiveSummary(row.summary);
      if (row.metrics) setLiveMetrics(row.metrics);
      if (typeof row.duration_seconds === "number") setDurationSeconds(row.duration_seconds);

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

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (autoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [liveLogs.length, autoScroll]);

  const startTime = new Date(run.started_at);
  const formattedStart = startTime.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });

  const durationText = useMemo(() => {
    if (typeof durationSeconds === "number") {
      if (durationSeconds < 60) {
        return `${durationSeconds.toFixed(1)}s`;
      }
      const mins = Math.floor(durationSeconds / 60);
      const secs = (durationSeconds % 60).toFixed(0);
      return `${mins}m ${secs}s`;
    }
    return isLive ? "Running..." : "Completed";
  }, [durationSeconds, isLive]);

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

  const isSuccess = liveStatus === "success";
  const isWarning = liveStatus === "warning";
  const isFailed = liveStatus === "failed";
  const isStopped = liveStatus === "stopped";

  const headerTone: DialogTone = isSuccess
    ? "success"
    : isWarning
      ? "warning"
      : isFailed
        ? "danger"
        : isStopped
          ? "neutral"
          : "brand";

  const statusIcon = isSuccess ? (
    <CheckCircle2 className="size-5" />
  ) : isWarning ? (
    <AlertTriangle className="size-5" />
  ) : isFailed ? (
    <XCircle className="size-5" />
  ) : isStopped ? (
    <Square className="size-4" />
  ) : (
    <RefreshCw className="size-5 animate-spin" />
  );

  const statusBadge = isLive ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success-soft-foreground animate-pulse">
      <span className="size-1.5 rounded-full bg-success" />
      LIVE STREAMING
    </span>
  ) : (
    <span
      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
        isSuccess
          ? "border-success-border bg-success-soft text-success-soft-foreground"
          : isWarning
            ? "border-warning-border bg-warning-soft text-warning-soft-foreground"
            : isFailed
              ? "border-danger-border bg-danger-soft text-danger-soft-foreground"
              : isStopped
                ? "border-border bg-surface-raised text-muted-foreground"
                : "border-info-border bg-info-soft text-info-soft-foreground"
      }`}
    >
      {liveStatus}
    </span>
  );

  return (
    <AppDialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="xl"
    >
      <AppDialogHeader
        icon={statusIcon}
        tone={headerTone}
        title={run.workflow_name}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {run.workflow_id}
            </span>
            {statusBadge}
          </div>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span>{formattedStart}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" />
              {durationText}
            </span>
            <span>·</span>
            <span className="capitalize">{run.trigger_type.replace("_", " ")}</span>
          </span>
        }
        actions={
          run.github_run_url ? (
            <a
              href={run.github_run_url}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground-secondary transition-colors hover:bg-muted"
            >
              <span>GitHub Action</span>
              <ExternalLink className="size-3.5" />
            </a>
          ) : undefined
        }
      />

      {/* Light Telemetry Summary & Terminal Controls */}
      <AppDialogSubHeader className="space-y-3 py-3">
        {(liveSummary || isLive || (liveMetrics && Object.keys(liveMetrics).length > 0)) && (
          <div className="space-y-2 border-b border-border/80 pb-3">
            {(liveSummary || isLive) && (
              <div className="text-xs sm:text-sm text-foreground-secondary">
                <span className="mr-1.5 font-semibold text-foreground">Summary:</span>
                <span>
                  {liveSummary ||
                    (isLive ? "Worker executing locally..." : "Completed execution.")}
                </span>
              </div>
            )}

            {liveMetrics && Object.keys(liveMetrics).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Layers className="size-3.5" />
                  Metrics:
                </span>
                {Object.entries(liveMetrics)
                  .filter(
                    ([, val]) =>
                      val === null || typeof val !== "object" || Array.isArray(val)
                  )
                  .map(([key, val]) => {
                    const rawStr = Array.isArray(val) ? val.join(", ") : String(val);
                    const displayVal =
                      rawStr.length > 64 ? `${rawStr.slice(0, 61)}...` : rawStr;
                    return (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground-secondary"
                      >
                        <span className="text-muted-foreground">{key}:</span>
                        <span className="font-semibold text-foreground">{displayVal}</span>
                      </span>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <Terminal className="size-4 text-primary" />
            <span>live_stream.log</span>
            <span className="text-subtle-foreground">({filteredLogs.length} lines)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoScroll(!autoScroll)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                autoScroll
                  ? "border-success-border bg-success-soft text-success-soft-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-surface-raised"
              }`}
              title="Automatically follow new output"
            >
              <ArrowDown
                className={`size-3 ${autoScroll ? "text-success" : "text-subtle-foreground"}`}
              />
              <span>Auto-Scroll {autoScroll ? "ON" : "OFF"}</span>
            </button>

            <div className="relative">
              <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle-foreground" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter logs..."
                className="w-32 rounded-lg border border-border bg-card py-1 pr-6 pl-8 text-xs text-foreground-secondary placeholder-subtle-foreground focus:border-primary focus:outline-none sm:w-44"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle-foreground hover:text-foreground-secondary cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="size-3.5 text-success" />
                  <span className="text-success-soft-foreground">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  <span>Copy Logs</span>
                </>
              )}
            </button>
          </div>
        </div>
      </AppDialogSubHeader>

      {/* Terminal viewport: always dark (.dark scope), in both themes */}
      <AppDialogBody padded={false} className="bg-surface-raised/70 p-4 sm:p-5">
        <div className="min-h-[260px] max-h-[50vh] overflow-y-auto dark rounded-xl border border-border bg-background p-4 font-mono text-[11px] leading-relaxed text-foreground-secondary select-text sm:text-xs custom-scrollbar">
          {filteredLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center py-12 text-muted-foreground">
              {searchTerm ? (
                "No log lines match your search filter."
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <RefreshCw className="size-5 animate-spin text-primary" />
                  <span>Waiting for worker process stdout output...</span>
                </div>
              )}
            </div>
          ) : (
            filteredLogs.map((line: string, idx: number) => {
              let lineClass = "text-foreground-secondary";
              if (
                line.includes("[ERROR]") ||
                line.includes("✗") ||
                line.includes("Fatal error") ||
                line.includes("[stderr]")
              ) {
                lineClass = "text-danger font-semibold";
              } else if (
                line.includes("[WARN]") ||
                line.includes("⚠") ||
                line.includes("429")
              ) {
                lineClass = "text-warning-soft-foreground";
              } else if (line.includes("✓") || line.includes("[SUCCESS]")) {
                lineClass = "text-success";
              } else if (
                line.includes("[INFO]") ||
                line.includes("[CLI]") ||
                line.includes("[Schedule]") ||
                line.includes("[FORCE BYPASS]")
              ) {
                lineClass = "text-info-soft-foreground";
              } else if (line.startsWith("===") || line.startsWith("---")) {
                lineClass = "text-muted-foreground";
              }

              return (
                <div
                  key={idx}
                  className={`rounded px-1 py-0.5 whitespace-pre-wrap transition-colors hover:bg-card ${lineClass}`}
                >
                  {line}
                </div>
              );
            })
          )}
          <div ref={terminalEndRef} />
        </div>
      </AppDialogBody>

      <AppDialogFooter meta={`${liveLogs.length} total log lines`}>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
        >
          Close
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
