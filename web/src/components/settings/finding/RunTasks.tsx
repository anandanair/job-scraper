"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Play, RefreshCw, Square, Terminal } from "lucide-react";
import { toast } from "sonner";
import { RunReportPanel, type RunTarget } from "@/components/activity/RunReportPanel";
import { Checkbox } from "@/components/ui/checkbox";
import type { AutomationWorkflowId } from "@/types";
import { SettingsCard, SettingsDisclosure } from "../SettingsPrimitives";
import { repoPath, type GitRepoInfo } from "./repo";

interface RunningWorkflowInfo {
  workflow_id: AutomationWorkflowId;
  pid: number;
  started_at: string;
}

/** What runs on this computer. */
const TASKS: { workflowId: AutomationWorkflowId; name: string; description: string }[] = [
  { workflowId: "visit", name: "Find new jobs", description: "Looks for jobs now and checks them against your plan, within the day's limits." },
  { workflowId: "customize_resumes", name: "Tailor resumes", description: "Writes resumes for the jobs you marked as interested." },
  { workflowId: "job_manager", name: "Clean up expired jobs", description: "Checks older jobs and hides the ones that closed." },
];

/** The workflows on GitHub, which still do one big search a day. */
const WORKFLOWS: {
  id: string;
  workflowId: AutomationWorkflowId;
  name: string;
  cron: string;
  description: string;
}[] = [
  {
    id: "scrape_jobs.yml",
    workflowId: "scrape_jobs",
    name: "Find new jobs",
    cron: "12 * * * *",
    description: "Scans your active job boards for fresh postings.",
  },
  {
    id: "score_jobs.yml",
    workflowId: "score_jobs",
    name: "Score new jobs",
    cron: "17 */4 * * *",
    description: "Evaluates unscored jobs against your resume and preferences.",
  },
  {
    id: "hourly_resume_customization.yml",
    workflowId: "customize_resumes",
    name: "Tailor resumes",
    cron: "47 */4 * * *",
    description: "Creates tailored resume versions for jobs you marked as interested.",
  },
  {
    id: "job_manager.yml",
    workflowId: "job_manager",
    name: "Clean up expired jobs",
    cron: "25 17 * * *",
    description: "Checks job links and archives closed or outdated postings.",
  },
];

/** Starts a task on this computer now. */
export default function RunTasks({ repoInfo, onGitHub, canRunAll }: { repoInfo: GitRepoInfo; onGitHub: boolean; canRunAll: boolean }) {
  const [runningWorkflows, setRunningWorkflows] = useState<RunningWorkflowInfo[]>([]);
  const [wholeDay, setWholeDay] = useState(true);
  const [dryRun, setDryRun] = useState(false);
  const [startingAll, setStartingAll] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<RunTarget | null>(null);

  const fetchRunningWorkflows = useCallback(async () => {
    try {
      const res = await fetch("/api/system/trigger-workflow");
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.runningWorkflows)) {
          setRunningWorkflows(data.runningWorkflows);
        }
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    fetchRunningWorkflows();
    const interval = setInterval(
      fetchRunningWorkflows,
      runningWorkflows.length > 0 ? 1500 : 4000
    );
    return () => clearInterval(interval);
  }, [fetchRunningWorkflows, runningWorkflows.length]);

  const handleRunFullPipelineNow = async () => {
    setStartingAll(true);
    try {
      const res = await fetch("/api/system/local-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run-now" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Couldn't start.");
      }
      toast.success(data.message || "Started. You can carry on.");
    } catch (err: any) {
      toast.error(err?.message || "Couldn't start.");
    } finally {
      setStartingAll(false);
    }
  };

  const handleOpenLiveModal = (workflowId: AutomationWorkflowId) => {
    const running = runningWorkflows.find((r) => r.workflow_id === workflowId);
    // The friendly run report for this task's current (or about-to-start) run
    setReportTarget({ workflowId, since: running ? running.started_at : new Date().toISOString() });
  };

  const handleRunWorkflowLocally = async (
    workflowId: AutomationWorkflowId,
    workflowName: string
  ) => {
    try {
      setActionLoadingId(workflowId);
      const res = await fetch("/api/system/trigger-workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflow_id: workflowId,
          force: wholeDay,
          // Looking for jobs can't be tried without saving.
          dryRun: dryRun && workflowId !== "visit",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || `Failed to start ${workflowName}.`);
      } else {
        toast.success(`Started "${workflowName}"`, {
          action: {
            label: "Watch live",
            onClick: () => handleOpenLiveModal(workflowId),
          },
          duration: 10000,
        });
        await fetchRunningWorkflows();
      }
    } catch (err: any) {
      toast.error(err?.message || `Network error starting ${workflowName}.`);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancelWorkflow = async (
    workflowId: AutomationWorkflowId,
    workflowName: string
  ) => {
    try {
      setActionLoadingId(workflowId);
      const res = await fetch("/api/system/trigger-workflow", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflow_id: workflowId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || `Failed to stop ${workflowName}.`);
      } else {
        toast.info(`Stopped "${workflowName}".`);
        await fetchRunningWorkflows();
      }
    } catch (err: any) {
      toast.error(err?.message || `Network error stopping ${workflowName}.`);
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Do something now</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Start a task on this computer and follow it live.</p>
        </div>
        {canRunAll && (
          <button
            type="button"
            onClick={handleRunFullPipelineNow}
            disabled={startingAll}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer sm:self-auto"
          >
            <Play className="size-3.5 fill-current" />
            <span>Do all three</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {TASKS.map((wf) => {
          const runningRec = runningWorkflows.find((r) => r.workflow_id === wf.workflowId);
          const isRunning = Boolean(runningRec);
          const isLoading = actionLoadingId === wf.workflowId;

          return (
            <div
              key={wf.workflowId}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all ${
                isRunning
                  ? "border-success bg-success-soft/30 ring-1 ring-success/20"
                  : "border-border bg-muted/30"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h4 className="text-xs sm:text-sm font-semibold text-foreground">
                    {wf.name}
                  </h4>
                  {isRunning && (
                    <span className="size-2 rounded-full bg-success animate-pulse shrink-0" />
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-snug">
                  {wf.description}
                </p>
              </div>

              <div className="mt-3 pt-3 border-t border-border/80 flex items-center justify-between gap-2">
                {isRunning ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCancelWorkflow(wf.workflowId, wf.name)}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1 rounded-lg bg-danger px-2.5 py-1.5 text-xs font-semibold text-danger-foreground hover:bg-danger/90 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Square className="size-3 fill-current" />
                      <span>Stop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenLiveModal(wf.workflowId)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-success-soft-foreground hover:underline cursor-pointer"
                    >
                      <Terminal className="size-3.5" />
                      <span>Watch live</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRunWorkflowLocally(wf.workflowId, wf.name)}
                    disabled={isLoading || runningWorkflows.length > 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isLoading ? (
                      <RefreshCw className="size-3 animate-spin" />
                    ) : (
                      <Play className="size-3 fill-current text-primary" />
                    )}
                    <span>Run now</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <SettingsDisclosure label="More options">
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground-secondary">
              <Checkbox checked={wholeDay} onCheckedChange={(checked) => setWholeDay(checked)} />
              <span>Do as much as is allowed now, even if it ran a short while ago</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground-secondary">
              <Checkbox checked={dryRun} onCheckedChange={(checked) => setDryRun(checked)} />
              <span>Try resumes and clean-up without saving</span>
            </label>
          </div>
          {onGitHub && (
            <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOWS.map((wf) => (
                <div
                  key={wf.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2"
                >
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {wf.cron}
                  </span>
                  <a
                    href={`https://github.com/${repoPath(repoInfo)}/actions/workflows/${wf.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    <span>{wf.name}</span>
                    <ExternalLink className="size-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </SettingsDisclosure>
      <RunReportPanel target={reportTarget} onClose={() => setReportTarget(null)} />
    </SettingsCard>
  );
}
