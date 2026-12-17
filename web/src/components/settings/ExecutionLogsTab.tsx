"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Terminal,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ExternalLink,
  ChevronRight,
  Layers,
  Play,
  ChevronDown,
  Square,
  Radio,
} from "lucide-react";
import { AutomationRun, AutomationWorkflowId } from "@/types";
import { createClient } from "@/utils/supabase/client";
import { ExecutionLogModal } from "./ExecutionLogModal";
import { toast } from "sonner";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

interface StatsData {
  total: number;
  success: number;
  warning: number;
  failed: number;
  stopped: number;
  running: number;
}

const WORKFLOW_FILTERS: { id: string; label: string; workflowId?: AutomationWorkflowId }[] = [
  { id: "all", label: "All tasks" },
  { id: "scrape_jobs", label: "Find jobs", workflowId: "scrape_jobs" },
  { id: "score_jobs", label: "Score jobs", workflowId: "score_jobs" },
  { id: "customize_resumes", label: "Tailor resumes", workflowId: "customize_resumes" },
  { id: "job_manager", label: "Cleanup", workflowId: "job_manager" },
];

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "success", label: "Succeeded" },
  { id: "warning", label: "Warnings" },
  { id: "failed", label: "Failed" },
  { id: "stopped", label: "Stopped" },
];

function formatTimeAgo(isoString: string): string {
  const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number") return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(0);
  return `${mins}m ${secs}s`;
}

type RealtimeConnectionStatus = "connecting" | "live" | "paused" | "offline";

export function ExecutionLogsTab() {
  const [allRuns, setAllRuns] = useState<AutomationRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWorkflow, setSelectedWorkflow] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedRun, setSelectedRun] = useState<AutomationRun | null>(null);
  const [realtimeEnabled, setRealtimeEnabled] = useState(true);
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>("connecting");

  const [triggerDropdownOpen, setTriggerDropdownOpen] = useState(false);
  const [triggerLoading, setTriggerLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const stats = useMemo<StatsData>(() => {
    const computed: StatsData = {
      total: allRuns.length,
      success: 0,
      warning: 0,
      failed: 0,
      stopped: 0,
      running: 0,
    };
    for (const r of allRuns) {
      if (r.status === "success") computed.success++;
      else if (r.status === "warning") computed.warning++;
      else if (r.status === "failed") computed.failed++;
      else if (r.status === "stopped") computed.stopped++;
      else if (r.status === "running") computed.running++;
    }
    return computed;
  }, [allRuns]);

  const runs = useMemo(() => {
    return allRuns.filter((r) => {
      if (selectedWorkflow !== "all" && r.workflow_id !== selectedWorkflow) return false;
      if (selectedStatus !== "all" && r.status !== selectedStatus) return false;
      return true;
    });
  }, [allRuns, selectedWorkflow, selectedStatus]);

  const fetchRuns = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/system/automation-runs?limit=100");
      if (!res.ok) throw new Error("Failed to load run history");
      const json = await res.json();
      if (json.success) {
        setAllRuns(json.runs || []);
      }
    } catch (err) {
      console.error("Error loading run history:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  useEffect(() => {
    if (!realtimeEnabled) {
      setConnectionStatus("paused");
      return;
    }

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch (err) {
      console.warn("[ExecutionLogsTab] Supabase client unavailable:", err);
      setConnectionStatus("offline");
      return;
    }

    setConnectionStatus("connecting");

    const channel = supabase
      .channel("jobtrack-realtime-automation-runs")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "automation_runs",
        },
        (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const incoming = payload.new as AutomationRun;
            if (!incoming?.id) return;
            setAllRuns((prev) => {
              const without = prev.filter((item) => item.id !== incoming.id);
              const next = [incoming, ...without];
              next.sort(
                (a, b) =>
                  new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
              );
              return next.slice(0, 100);
            });
          } else if (payload.eventType === "DELETE") {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (!deletedId) return;
            setAllRuns((prev) => prev.filter((item) => item.id !== deletedId));
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setConnectionStatus("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnectionStatus("offline");
        }
      });

    return () => {
      channel.unsubscribe();
      supabase.removeChannel(channel);
    };
  }, [realtimeEnabled]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setTriggerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const openLiveRun = (workflowId: AutomationWorkflowId, workflowName: string) => {
    const nowIso = new Date().toISOString();
    setSelectedRun({
      id: "live-" + workflowId,
      workflow_name: workflowName,
      workflow_id: workflowId,
      status: "running",
      trigger_type: "local_web",
      started_at: nowIso,
      metrics: {},
      error_count: 0,
      warning_count: 0,
      errors_list: [],
      created_at: nowIso,
    });
  };

  const handleTriggerFromLogs = async (
    workflowId: AutomationWorkflowId,
    name: string
  ) => {
    try {
      setTriggerLoading(true);
      setTriggerDropdownOpen(false);
      const res = await fetch("/api/system/trigger-workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflow_id: workflowId, force: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to start task.");
      } else {
        toast.success(`Started "${name}"`, {
          action: { label: "Watch live", onClick: () => openLiveRun(workflowId, name) },
          duration: 10000,
        });
        setRealtimeEnabled(true);
        if (connectionStatus !== "live") {
          setTimeout(() => fetchRuns(), 1200);
        }
      }
    } catch (e: any) {
      toast.error(e?.message || "Network error");
    } finally {
      setTriggerLoading(false);
    }
  };

  return (
    <div className="space-y-4 md:flex md:h-full md:min-h-0 md:flex-col md:space-y-0 md:gap-4">
      <div className="shrink-0">
        <SettingsSectionHeader
          title="Run history"
          description="Recent automatic and manual runs, kept for the latest 100 executions."
          action={
          <div className="flex flex-wrap items-center gap-2">
            {/* Run task dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setTriggerDropdownOpen((v) => !v)}
                disabled={triggerLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {triggerLoading ? (
                  <RefreshCw className="size-3.5 animate-spin" />
                ) : (
                  <Play className="size-3.5 fill-current" />
                )}
                <span>Run task</span>
                <ChevronDown className="size-3.5 opacity-80" />
              </button>

              {triggerDropdownOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-xl border border-border bg-popover py-1.5 text-xs shadow-xl">
                  {(
                    [
                      { id: "scrape_jobs", name: "Find new jobs", dot: "bg-primary" },
                      { id: "score_jobs", name: "Score new jobs", dot: "bg-success" },
                      { id: "customize_resumes", name: "Tailor resumes", dot: "bg-warning" },
                      { id: "job_manager", name: "Clean up expired jobs", dot: "bg-info" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTriggerFromLogs(item.id, item.name)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-foreground-secondary hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                    >
                      <span className={`size-2 rounded-full ${item.dot}`} />
                      <span>{item.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setRealtimeEnabled((prev) => !prev)}
              title={
                realtimeEnabled
                  ? connectionStatus === "offline"
                    ? "Live updates disconnected — click to pause"
                    : "Live updates active — click to pause"
                  : "Live updates paused — click to resume"
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                !realtimeEnabled
                  ? "border-border bg-card text-muted-foreground hover:text-foreground"
                  : connectionStatus === "live"
                  ? "border-success-border bg-success-soft text-success-soft-foreground"
                  : connectionStatus === "offline"
                  ? "border-warning-border bg-warning-soft text-warning-soft-foreground"
                  : "border-info-border bg-info-soft text-info-soft-foreground"
              }`}
            >
              <Radio className="size-3.5" />
              <span>
                {!realtimeEnabled
                  ? "Paused"
                  : connectionStatus === "live"
                  ? "Live"
                  : connectionStatus === "offline"
                  ? "Offline"
                  : "Connecting"}
              </span>
            </button>

            <button
              type="button"
              onClick={fetchRuns}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground-secondary hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        }
        />
      </div>

      {/* 5-Up KPI Summary Strip */}
      <div className="grid shrink-0 grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs">
          <div className="rounded-xl bg-muted p-2 text-foreground-secondary">
            <Layers className="size-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total runs</p>
            <p className="text-lg font-bold text-foreground tabular-nums">{stats.total}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs">
          <div className="rounded-xl bg-success-soft p-2 text-success">
            <CheckCircle2 className="size-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Succeeded</p>
            <p className="text-lg font-bold text-success tabular-nums">{stats.success}</p>
          </div>
        </div>

        <div
          title="Runs that succeeded with rate-limit retries"
          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs"
        >
          <div className="rounded-xl bg-warning-soft p-2 text-warning">
            <AlertTriangle className="size-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Warnings</p>
            <p className="text-lg font-bold text-warning tabular-nums">{stats.warning}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs">
          <div className="rounded-xl bg-danger-soft p-2 text-danger">
            <XCircle className="size-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-lg font-bold text-danger tabular-nums">{stats.failed}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-xs col-span-2 sm:col-span-1">
          <div className="rounded-xl bg-muted p-2 text-muted-foreground">
            <Square className="size-4" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Stopped</p>
            <p className="text-lg font-bold text-foreground-secondary tabular-nums">
              {stats.stopped}
            </p>
          </div>
        </div>
      </div>

      {/* Compact Filter Bar */}
      <SettingsCard className="shrink-0 p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {WORKFLOW_FILTERS.map((wf) => {
              const isActive = selectedWorkflow === wf.id;
              return (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setSelectedWorkflow(wf.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {wf.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t lg:border-t-0 border-border pt-2.5 lg:pt-0">
            {STATUS_FILTERS.map((st) => {
              const isActive = selectedStatus === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStatus(st.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-inverse text-inverse-foreground"
                      : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </SettingsCard>

      {/* Runs List (scrolls independently on desktop) */}
      <div className="space-y-2.5 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1 pb-4">
        {loading && runs.length === 0 ? (
          <SettingsCard className="py-12 text-center text-muted-foreground">
            <RefreshCw className="mx-auto mb-2 size-5 animate-spin text-primary" />
            <p className="text-sm font-medium">Loading run history...</p>
          </SettingsCard>
        ) : runs.length === 0 ? (
          <SettingsCard className="py-12 text-center text-muted-foreground">
            <Terminal className="mx-auto mb-2 size-7 text-subtle-foreground opacity-60" />
            <p className="text-sm font-semibold text-foreground-secondary">No runs recorded yet</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
              Runs appear here whenever scraping, scoring, resume tailoring, or cleanup finishes.
            </p>
          </SettingsCard>
        ) : (
          runs.map((run) => {
            const isSuccess = run.status === "success";
            const isWarning = run.status === "warning";
            const isFailed = run.status === "failed";
            const isStopped = run.status === "stopped";

            return (
              <div
                key={run.id}
                onClick={() => setSelectedRun(run)}
                className="group rounded-2xl border border-border bg-card p-4 shadow-xs hover:border-primary/40 transition-all cursor-pointer"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 rounded-xl p-2 shrink-0 ${
                        isSuccess
                          ? "bg-success-soft text-success"
                          : isWarning
                          ? "bg-warning-soft text-warning"
                          : isFailed
                          ? "bg-danger-soft text-danger"
                          : isStopped
                          ? "bg-muted text-muted-foreground"
                          : "bg-info-soft text-info"
                      }`}
                    >
                      {isSuccess && <CheckCircle2 className="size-4" />}
                      {isWarning && <AlertTriangle className="size-4" />}
                      {isFailed && <XCircle className="size-4" />}
                      {isStopped && <Square className="size-4" />}
                      {run.status === "running" && (
                        <RefreshCw className="size-4 animate-spin text-success" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                          {run.workflow_name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            isSuccess
                              ? "bg-success-soft text-success-soft-foreground"
                              : isWarning
                              ? "bg-warning-soft text-warning-soft-foreground"
                              : isFailed
                              ? "bg-danger-soft text-danger-soft-foreground"
                              : isStopped
                              ? "bg-muted text-muted-foreground"
                              : "bg-info-soft text-info-soft-foreground"
                          }`}
                        >
                          {run.status}
                        </span>
                        {run.warning_count > 0 && (
                          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground">
                            {run.warning_count} rate-limit{" "}
                            {run.warning_count === 1 ? "retry" : "retries"}
                          </span>
                        )}
                      </div>

                      {run.summary && (
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {run.summary}
                        </p>
                      )}

                      {run.metrics && Object.keys(run.metrics).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {Object.entries(run.metrics)
                            .filter(
                              ([, v]) =>
                                v === null || typeof v !== "object" || Array.isArray(v)
                            )
                            .slice(0, 5)
                            .map(([k, v]) => {
                              const rawStr = Array.isArray(v) ? v.join(", ") : String(v);
                              const displayVal =
                                rawStr.length > 44 ? `${rawStr.slice(0, 41)}...` : rawStr;
                              return (
                                <span
                                  key={k}
                                  className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                                >
                                  {k}:{" "}
                                  <span className="font-semibold text-foreground-secondary">
                                    {displayVal}
                                  </span>
                                </span>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 border-border pt-2.5 sm:pt-0 shrink-0">
                    <div className="text-left sm:text-right text-xs text-muted-foreground">
                      <p className="font-medium text-foreground-secondary">
                        {formatTimeAgo(run.started_at)}
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-subtle-foreground">
                        <Clock className="size-3" />
                        <span>{formatDuration(run.duration_seconds)}</span>
                        <span>&middot;</span>
                        <span className="capitalize">
                          {run.trigger_type.replace("_", " ")}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {run.github_run_url && (
                        <a
                          href={run.github_run_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg p-1.5 text-subtle-foreground hover:bg-muted hover:text-primary transition-colors"
                          title="Open in GitHub Actions"
                        >
                          <ExternalLink className="size-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRun(run);
                        }}
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          run.status === "running"
                            ? "border-success-border bg-success-soft text-success-soft-foreground"
                            : "border-border bg-card text-foreground-secondary hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        {run.status === "running" ? (
                          <>
                            <Terminal className="size-3.5 text-success" />
                            <span>Watch live</span>
                          </>
                        ) : (
                          <>
                            <span>View logs</span>
                            <ChevronRight className="size-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedRun && (
        <ExecutionLogModal
          run={selectedRun}
          onClose={() => setSelectedRun(null)}
        />
      )}
    </div>
  );
}
