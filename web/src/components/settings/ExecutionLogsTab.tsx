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
  Filter,
  Info,
  Layers,
  Sparkles,
  Play,
  ChevronDown,
  Check,
  Square,
  Radio,
} from "lucide-react";
import { AutomationRun, AutomationWorkflowId } from "@/types";
import { createClient } from "@/utils/supabase/client";
import { ExecutionLogModal } from "./ExecutionLogModal";
import { toast } from "sonner";

interface StatsData {
  total: number;
  success: number;
  warning: number;
  failed: number;
  stopped?: number;
  running: number;
}

const WORKFLOW_FILTERS: { id: string; label: string; workflowId?: AutomationWorkflowId }[] = [
  { id: "all", label: "All Workflows" },
  { id: "scrape_jobs", label: "Job Scraper", workflowId: "scrape_jobs" },
  { id: "score_jobs", label: "AI Scorer", workflowId: "score_jobs" },
  { id: "customize_resumes", label: "Resume Tailor", workflowId: "customize_resumes" },
  { id: "job_manager", label: "Expiration Manager", workflowId: "job_manager" },
];

const STATUS_FILTERS = [
  { id: "all", label: "All Statuses" },
  { id: "success", label: "Success" },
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
  if (typeof seconds !== "number") return "-";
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
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>("connecting");

  // Trigger dropdown states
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
      else if (r.status === "stopped") computed.stopped = (computed.stopped || 0) + 1;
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
      if (!res.ok) throw new Error("Failed to load automation runs");
      const json = await res.json();

      if (json.success) {
        setAllRuns(json.runs || []);
      }
    } catch (err) {
      console.error("Error loading execution logs:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  // Supabase Realtime WebSocket subscription for automation_runs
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
              next.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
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
        if (status === "SUBSCRIBED") {
          setConnectionStatus("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnectionStatus("offline");
        }
      });

    return () => {
      channel.unsubscribe();
      supabase.removeChannel(channel);
    };
  }, [realtimeEnabled]);

  // Close dropdown on outside click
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

  const handleTriggerFromLogs = async (workflowId: AutomationWorkflowId, name: string) => {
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
        toast.error(data.error || "Failed to trigger workflow.");
      } else {
        toast.success(`Started ${name} locally (PID: ${data.pid}).`, {
          action: { label: "Watch live stream", onClick: () => openLiveRun(workflowId, name) },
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
    <div className="space-y-6">
      {/* Top Banner / Explainer */}
      <div className="p-4 rounded-xl border border-hero-primary-border bg-linear-to-r from-hero-primary-start via-hero-primary-mid to-hero-primary-end text-muted-foreground flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-primary-soft border border-primary-border text-primary">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
              Workflow Execution Telemetry
              <span className="text-xs font-normal text-primary-soft-foreground px-2 py-0.5 rounded-full bg-primary-soft border border-primary-border">
                100 Runs Retention
              </span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Live execution logs, non-fatal rate-limit warnings, and runtime metrics for all GitHub Action and local workflows.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
          {/* Run Job Locally Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setTriggerDropdownOpen(!triggerDropdownOpen)}
              disabled={triggerLoading}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success hover:bg-success/90 text-success-foreground flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
            >
              {triggerLoading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>Run Job Locally</span>
              <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
            </button>

            {triggerDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-56 bg-popover border border-border rounded-xl shadow-xl z-30 py-1.5 text-xs divide-y divide-border">
                <div className="px-3 py-1 text-[10px] uppercase font-bold text-subtle-foreground tracking-wider">
                  Select Workflow To Run
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => handleTriggerFromLogs("scrape_jobs", "Daily Job Scraper")}
                    className="w-full text-left px-3 py-2 text-foreground-secondary hover:bg-surface-raised hover:text-foreground flex items-center gap-2 transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    <span>Daily Job Scraper</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerFromLogs("score_jobs", "AI Job Scorer")}
                    className="w-full text-left px-3 py-2 text-foreground-secondary hover:bg-surface-raised hover:text-foreground flex items-center gap-2 transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-success" />
                    <span>AI Job Scorer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerFromLogs("customize_resumes", "ATS Resume Tailor")}
                    className="w-full text-left px-3 py-2 text-foreground-secondary hover:bg-surface-raised hover:text-foreground flex items-center gap-2 transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-warning" />
                    <span>ATS Resume Tailor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerFromLogs("job_manager", "Job Expiration Manager")}
                    className="w-full text-left px-3 py-2 text-foreground-secondary hover:bg-surface-raised hover:text-foreground flex items-center gap-2 transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-info" />
                    <span>Job Expiration Manager</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setRealtimeEnabled((prev) => !prev)}
            title={
              realtimeEnabled
                ? connectionStatus === "offline"
                  ? "Realtime disconnected — click to pause or use Refresh"
                  : "Subscribed to Supabase Realtime — click to pause live updates"
                : "Realtime paused — click to resume live updates"
            }
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              !realtimeEnabled
                ? "bg-card text-muted-foreground border-border hover:text-foreground"
                : connectionStatus === "live"
                ? "bg-success/10 text-success border-success/30 hover:bg-success/15"
                : connectionStatus === "offline"
                ? "bg-warning/10 text-warning-soft-foreground border-warning/30 hover:bg-warning/15"
                : "bg-info/10 text-info-soft-foreground border-info/30"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                !realtimeEnabled
                  ? "bg-muted-foreground"
                  : connectionStatus === "live"
                  ? "bg-success animate-pulse"
                  : connectionStatus === "offline"
                  ? "bg-warning"
                  : "bg-info animate-pulse"
              }`}
            />
            <Radio className="w-3.5 h-3.5 opacity-80" />
            <span>
              {!realtimeEnabled
                ? "Realtime Paused"
                : connectionStatus === "live"
                ? "Realtime Live"
                : connectionStatus === "offline"
                ? "Realtime Offline"
                : "Connecting..."}
            </span>
          </button>

          <button
            type="button"
            onClick={fetchRuns}
            disabled={loading}
            className="p-1.5 px-2.5 rounded-lg text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground flex items-center gap-1.5 transition-colors disabled:opacity-50"
            title="Refresh logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>


      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Runs */}
        <div className="p-4 rounded-xl bg-card border border-border shadow-sm flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-surface-raised text-foreground-secondary">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Recorded Runs</div>
            <div className="text-xl sm:text-2xl font-bold text-foreground">{stats.total}</div>
          </div>
        </div>

        {/* Success Runs */}
        <div className="p-4 rounded-xl bg-card border border-border shadow-sm flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-success-soft text-success">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Successful</div>
            <div className="text-xl sm:text-2xl font-bold text-success">{stats.success}</div>
          </div>
        </div>

        {/* Warning Runs (Rate limits etc.) */}
        <div className="p-4 rounded-xl bg-card border border-border shadow-sm flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-warning-soft text-warning">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
              Warnings
              <span className="text-[10px] text-subtle-foreground font-normal">(429 / retry)</span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-warning">{stats.warning}</div>
          </div>
        </div>

        {/* Failed Runs */}
        <div className="p-4 rounded-xl bg-card border border-border shadow-sm flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-danger-soft text-danger">
            <XCircle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Failed</div>
            <div className="text-xl sm:text-2xl font-bold text-danger">{stats.failed}</div>
          </div>
        </div>

        {/* Stopped Runs */}
        <div className="p-4 rounded-xl bg-card border border-border shadow-sm flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-surface-raised text-muted-foreground">
            <Square className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Stopped</div>
            <div className="text-xl sm:text-2xl font-bold text-foreground-secondary">{stats.stopped || 0}</div>
          </div>
        </div>
      </div>

      {/* Filter Pills Toolbar */}
      <div className="p-4 rounded-xl bg-card border border-border shadow-sm space-y-3">
        {/* Workflow Filters */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="text-xs font-semibold text-subtle-foreground mr-1 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" /> Workflow:
          </span>
          {WORKFLOW_FILTERS.map((wf) => {
            const isActive = selectedWorkflow === wf.id;
            return (
              <button
                key={wf.id}
                type="button"
                onClick={() => setSelectedWorkflow(wf.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-surface-raised text-muted-foreground hover:bg-border"
                }`}
              >
                {wf.label}
              </button>
            );
          })}
        </div>

        {/* Status Filters */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1 border-t border-border">
          <span className="text-xs font-semibold text-subtle-foreground mr-2 flex items-center gap-1">
            Status:
          </span>
          {STATUS_FILTERS.map((st) => {
            const isActive = selectedStatus === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStatus(st.id)}
                className={`px-2.5 py-0.5 rounded-md text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-inverse text-inverse-foreground"
                    : "bg-muted text-muted-foreground hover:bg-surface-raised hover:text-foreground-secondary"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Runs List */}
      <div className="space-y-3">
        {loading && runs.length === 0 ? (
          <div className="p-12 text-center bg-card rounded-xl border border-border shadow-sm text-subtle-foreground">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-primary" />
            <p className="text-sm font-medium">Loading automation telemetry...</p>
          </div>
        ) : runs.length === 0 ? (
          <div className="p-12 text-center bg-card rounded-xl border border-border shadow-sm text-muted-foreground">
            <Terminal className="w-8 h-8 text-subtle-foreground mx-auto mb-2 opacity-50" />
            <p className="text-sm font-semibold text-foreground-secondary">No automation runs found</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              Runs are recorded whenever an actual scraping, scoring, tailoring, or manager job executes. Skipped
              hourly gatekeeper evaluations are excluded to preserve telemetry storage.
            </p>
          </div>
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
                className="group p-4 bg-card rounded-xl border border-border shadow-sm hover:border-primary/50 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Left: Status Icon + Title + Details */}
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 p-2 rounded-xl shrink-0 ${
                        isSuccess
                          ? "bg-success-soft text-success border border-success-border"
                          : isWarning
                          ? "bg-warning-soft text-warning border border-warning-border"
                          : isFailed
                          ? "bg-danger-soft text-danger border border-danger-border"
                          : isStopped
                          ? "bg-surface-raised text-muted-foreground border border-border"
                          : "bg-info-soft text-info border border-info-border"
                      }`}
                    >
                      {isSuccess && <CheckCircle2 className="w-4 h-4" />}
                      {isWarning && <AlertTriangle className="w-4 h-4" />}
                      {isFailed && <XCircle className="w-4 h-4" />}
                      {isStopped && <Square className="w-4 h-4" />}
                      {run.status === "running" && <RefreshCw className="w-4 h-4 animate-spin text-success" />}
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                          {run.workflow_name}
                        </span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-raised text-muted-foreground border border-border">
                          {run.workflow_id}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            isSuccess
                              ? "bg-success/12 text-success-soft-foreground"
                              : isWarning
                              ? "bg-warning/12 text-warning-soft-foreground"
                              : isFailed
                              ? "bg-danger/12 text-danger-soft-foreground"
                              : isStopped
                              ? "bg-border text-foreground-secondary"
                              : "bg-info/12 text-info-soft-foreground"
                          }`}
                        >
                          {run.status}
                        </span>

                        {/* Non-fatal warning flag */}
                        {run.warning_count > 0 && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-warning-soft text-warning-soft-foreground border border-warning-border">
                            ⚠️ {run.warning_count} rate-limit warning(s)
                          </span>
                        )}
                      </div>

                      {/* Summary sentence */}
                      {run.summary && (
                        <p className="text-xs text-muted-foreground line-clamp-1">{run.summary}</p>
                      )}

                      {/* Metrics tags (render compact scalars & short arrays only) */}
                      {run.metrics && Object.keys(run.metrics).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {Object.entries(run.metrics)
                            .filter(([, v]) => v === null || typeof v !== "object" || Array.isArray(v))
                            .slice(0, 6)
                            .map(([k, v]) => {
                              const rawStr = Array.isArray(v) ? v.join(", ") : String(v);
                              const displayVal = rawStr.length > 48 ? `${rawStr.slice(0, 45)}...` : rawStr;
                              return (
                                <span
                                  key={k}
                                  className="text-[11px] px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border font-mono"
                                >
                                  <span className="text-subtle-foreground">{k}:</span>{" "}
                                  <span className="font-semibold text-foreground-secondary">{displayVal}</span>
                                </span>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Timing + Action Button */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border shrink-0">
                    <div className="text-right text-xs text-muted-foreground space-y-0.5">
                      <div className="font-medium text-foreground-secondary">{formatTimeAgo(run.started_at)}</div>
                      <div className="flex items-center gap-1 text-[11px] text-subtle-foreground">
                        <Clock className="w-3 h-3" />
                        <span>{formatDuration(run.duration_seconds)}</span>
                        <span>•</span>
                        <span className="capitalize">{run.trigger_type.replace("_", " ")}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {run.github_run_url && (
                        <a
                          href={run.github_run_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-1.5 rounded-lg text-subtle-foreground hover:text-primary hover:bg-primary-soft border border-transparent hover:border-primary-border transition-colors"
                          title="Open GitHub Action Run"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRun(run);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          run.status === "running"
                            ? "text-success-soft-foreground bg-success-soft hover:bg-success/12 border border-success/50 animate-pulse font-bold"
                            : "text-primary-soft-foreground bg-primary-soft hover:bg-primary/12 border border-primary-border"
                        }`}
                      >
                        {run.status === "running" ? (
                          <>
                            <Terminal className="w-3.5 h-3.5 text-success" />
                            <span>Watch Live Terminal</span>
                          </>
                        ) : (
                          <>
                            <span>View Logs</span>
                            <ChevronRight className="w-3.5 h-3.5" />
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

      {/* Explanatory footer note */}
      <div className="p-3.5 rounded-xl bg-muted border border-border text-xs text-muted-foreground flex items-center gap-2">
        <Info className="w-4 h-4 text-subtle-foreground shrink-0" />
        <span>
          Telemetry logs are automatically pruned to retain the latest 100 actual worker executions (~7 to 10 days of
          complete history across all 4 workflows). Skipped hourly schedule checks are omitted.
        </span>
      </div>

      {/* Modal Dialog */}
      {selectedRun && (
        <ExecutionLogModal run={selectedRun} onClose={() => setSelectedRun(null)} />
      )}
    </div>
  );
}
