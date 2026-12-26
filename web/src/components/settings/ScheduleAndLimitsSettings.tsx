"use client";

import Link from "next/link";
import React, { useMemo, useState, useEffect, useCallback } from "react";
import {
  Play,
  Square,
  RefreshCw,
  Terminal,
  Laptop,
  Lock,
  GitFork,
  PauseCircle,
  MapPin,
  Download,
  ExternalLink,
  AlertTriangle,
  Clock,
  Globe,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import {
  AppSettings,
  AutomationMode,
  AutomationWorkflowId,
} from "@/types";
import type { PlanUsage } from "@/lib/plan/usage";
import type { AppUpdateStatusResponse } from "@/lib/app-update-client";
import {
  ModelDefinition,
  calculateMonthlyCost,
  estimateScrapeTriageUsage,
  resolveModelCatalogEntry,
} from "@/lib/setup/modelCatalog";
import {
  getAllowedExecutionTimes,
  getDefaultScheduleTime,
  normalizeTimezone,
  isValidTimezone,
} from "@/lib/schedule-utils";
import { RunReportPanel, RunTarget } from "@/components/activity/RunReportPanel";
import { GitHubAutomationDialog } from "@/components/setup/GitHubAutomationDialog";
import {
  SettingsCard,
  SettingsDisclosure,
  SettingsSectionHeader,
} from "./SettingsPrimitives";

import { AppSelect } from "@/components/ui/app-select";
import { Checkbox } from "@/components/ui/checkbox";
import { DemoLock } from "@/components/demo/DemoLock";
const HARD_SAFETY_SCRAPE_MAX = 30;

interface ScheduleAndLimitsSettingsProps {
  settings: AppSettings;
  planUsage: PlanUsage;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onNavigateToLogs?: () => void;
}

interface GitRepoInfo {
  detected: boolean;
  owner?: string | null;
  repo: string;
  isUpstream: boolean;
  upstreamOwner: string;
  upstreamRepo: string;
}

interface RunningWorkflowInfo {
  workflow_id: AutomationWorkflowId;
  pid: number;
  started_at: string;
}

const COMMON_TIMEZONES = [
  { value: "Asia/Singapore", label: "Singapore (UTC+8)" },
  { value: "Asia/Kolkata", label: "India (UTC+5:30)" },
  { value: "America/New_York", label: "US Eastern (ET)" },
  { value: "America/Chicago", label: "US Central (CT)" },
  { value: "America/Denver", label: "US Mountain (MT)" },
  { value: "America/Los_Angeles", label: "US Pacific (PT)" },
  { value: "Europe/London", label: "London (UK)" },
  { value: "Europe/Berlin", label: "Central Europe (CET)" },
  { value: "Asia/Dubai", label: "Dubai (UTC+4)" },
  { value: "Asia/Tokyo", label: "Tokyo (UTC+9)" },
  { value: "Australia/Sydney", label: "Sydney (AEST)" },
];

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

export function ScheduleAndLimitsSettings({
  settings,
  planUsage,
  onChange,
  onNavigateToLogs,
}: ScheduleAndLimitsSettingsProps) {
  const activeModel = useMemo<ModelDefinition>(
    () => resolveModelCatalogEntry(settings.llm_provider, settings.llm_model),
    [settings.llm_provider, settings.llm_model]
  );

  const isFreeTier =
    settings.llm_tier === "free" && activeModel.supportsFreeTier;

  const isLinkedinActive = planUsage.sources.includes("linkedin");
  const isCfActive = planUsage.sources.includes("careers_future");
  const isRemoteOkActive = planUsage.sources.includes("remote_ok");
  const isAtsActive = planUsage.sources.includes("ats");

  const getInitialDailyJobs = () =>
    typeof settings.max_jobs_per_search?.daily_jobs === "number"
      ? settings.max_jobs_per_search.daily_jobs
      : Math.max(1, (settings.jobs_to_score_per_run || 2) * 6);

  const getInitialDailyResumes = () =>
    typeof settings.max_jobs_per_search?.daily_resumes === "number"
      ? settings.max_jobs_per_search.daily_resumes
      : Math.max(1, (settings.jobs_to_customize_per_run || 1) * 6);

  const getInitialScrapeLinkedin = () => {
    const val =
      settings.max_jobs_per_search?.daily_scrape_linkedin ??
      settings.max_jobs_per_search?.linkedin ??
      15;
    return Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
  };

  const getInitialScrapeCf = () => {
    const val =
      settings.max_jobs_per_search?.daily_scrape_careers_future ??
      settings.max_jobs_per_search?.careers_future ??
      15;
    return Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
  };

  const getInitialScrapeRemoteOk = () =>
    Math.min(
      HARD_SAFETY_SCRAPE_MAX,
      Math.max(5, settings.max_jobs_per_search?.daily_scrape_remote_ok ?? 10)
    );

  const getInitialScrapeAts = () =>
    Math.min(
      HARD_SAFETY_SCRAPE_MAX,
      Math.max(5, settings.max_jobs_per_search?.daily_scrape_ats ?? 10)
    );

  const [dailyJobs, setDailyJobs] = useState<number>(getInitialDailyJobs);
  const [dailyResumes, setDailyResumes] = useState<number>(getInitialDailyResumes);
  const [dailyScrapeLinkedin, setDailyScrapeLinkedin] = useState<number>(
    getInitialScrapeLinkedin
  );
  const [dailyScrapeCf, setDailyScrapeCf] = useState<number>(getInitialScrapeCf);
  const [dailyScrapeRemoteOk, setDailyScrapeRemoteOk] = useState<number>(
    getInitialScrapeRemoteOk
  );
  const [dailyScrapeAts, setDailyScrapeAts] = useState<number>(getInitialScrapeAts);

  useEffect(() => {
    setDailyJobs(getInitialDailyJobs());
    setDailyResumes(getInitialDailyResumes());
    setDailyScrapeLinkedin(getInitialScrapeLinkedin());
    setDailyScrapeCf(getInitialScrapeCf());
    setDailyScrapeRemoteOk(getInitialScrapeRemoteOk());
    setDailyScrapeAts(getInitialScrapeAts());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.max_jobs_per_search?.daily_jobs,
    settings.max_jobs_per_search?.daily_resumes,
    settings.max_jobs_per_search?.daily_scrape_linkedin,
    settings.max_jobs_per_search?.daily_scrape_careers_future,
    settings.max_jobs_per_search?.daily_scrape_remote_ok,
    settings.max_jobs_per_search?.daily_scrape_ats,
    settings.max_jobs_per_search?.linkedin,
    settings.max_jobs_per_search?.careers_future,
    settings.jobs_to_score_per_run,
    settings.jobs_to_customize_per_run,
  ]);

  const triageConfig = useMemo(
    () => ({
      linkedinActive: isLinkedinActive,
      linkedinDailyScrape: dailyScrapeLinkedin,
      linkedinQueryCount: planUsage.searches,
      careersFutureActive: isCfActive,
      careersFutureDailyScrape: dailyScrapeCf,
      careersFutureQueryCount: planUsage.searches,
    }),
    [
      isLinkedinActive,
      dailyScrapeLinkedin,
      planUsage.searches,
      isCfActive,
      dailyScrapeCf,
    ]
  );

  const triageUsage = useMemo(
    () => estimateScrapeTriageUsage(triageConfig),
    [triageConfig]
  );

  const costCalc = useMemo(
    () =>
      calculateMonthlyCost(activeModel, settings.llm_tier, dailyJobs, dailyResumes, {
        triage: triageConfig,
      }),
    [
      activeModel,
      settings.llm_tier,
      dailyJobs,
      dailyResumes,
      triageConfig,
    ]
  );

  const totalDailyScraped =
    (isLinkedinActive ? dailyScrapeLinkedin : 0) +
    (isCfActive ? dailyScrapeCf : 0) +
    (isRemoteOkActive ? dailyScrapeRemoteOk : 0) +
    (isAtsActive ? dailyScrapeAts : 0);

  const commitMaxJobs = (overrides: Record<string, number>) => {
    onChange("max_jobs_per_search", {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      daily_jobs: dailyJobs,
      daily_resumes: dailyResumes,
      ...overrides,
    });
  };

  const handleDailyScrapeLinkedinChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeLinkedin(clamped);
    const perQuery = Math.max(1, Math.floor(clamped / Math.max(1, planUsage.searches)));
    commitMaxJobs({ daily_scrape_linkedin: clamped, linkedin: perQuery });
  };

  const handleDailyScrapeCfChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeCf(clamped);
    const perQuery = Math.max(1, Math.floor(clamped / Math.max(1, planUsage.searches)));
    commitMaxJobs({ daily_scrape_careers_future: clamped, careers_future: perQuery });
  };

  const handleDailyScrapeRemoteOkChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeRemoteOk(clamped);
    commitMaxJobs({ daily_scrape_remote_ok: clamped });
  };

  const handleDailyScrapeAtsChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeAts(clamped);
    commitMaxJobs({ daily_scrape_ats: clamped });
  };

  const applySafeRateGuardrails = () => {
    const safeDelay = isFreeTier ? activeModel.recommendedFreeDelaySeconds : 1;
    const safeRpm = isFreeTier ? activeModel.recommendedFreeRpm : 60;
    onChange("llm_request_delay_seconds", safeDelay);
    onChange("llm_max_rpm", safeRpm);
  };

  const handleDailyJobsChange = (val: number) => {
    setDailyJobs(val);
    onChange("jobs_to_score_per_run", Math.max(1, Math.ceil(val / 6)));
    commitMaxJobs({ daily_jobs: val });
    applySafeRateGuardrails();
  };

  const handleDailyResumesChange = (val: number) => {
    setDailyResumes(val);
    onChange("jobs_to_customize_per_run", Math.max(1, Math.ceil(val / 6)));
    commitMaxJobs({ daily_resumes: val });
    applySafeRateGuardrails();
  };

  // --- Schedule, Automation Mode, Manual Runner & Updates ---
  const [repoInfo, setRepoInfo] = useState<GitRepoInfo>({
    detected: false,
    owner: null,
    repo: "shortlisted",
    isUpstream: true,
    upstreamOwner: "anandanair",
    upstreamRepo: "shortlisted",
  });
  const [currentTimeStr, setCurrentTimeStr] = useState("");
  const [runningWorkflows, setRunningWorkflows] = useState<RunningWorkflowInfo[]>([]);
  const [forceBypass, setForceBypass] = useState(true);
  const [dryRun, setDryRun] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<RunTarget | null>(null);

  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateStatusResponse | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [forkToken, setForkToken] = useState("");
  const [syncingFork, setSyncingFork] = useState(false);

  const [localSched, setLocalSched] = useState<{
    supported: boolean;
    taskLabel: string;
    enabled: boolean;
  } | null>(null);
  const [schedLoading, setSchedLoading] = useState(false);
  const [githubDialogOpen, setGithubDialogOpen] = useState(false);
  // Data kept on this computer: GitHub cloud runs can't reach it.
  const [localDatabase, setLocalDatabase] = useState(false);

  const currentTz = settings.schedule_timezone || "Asia/Singapore";
  const currentHour = typeof settings.schedule_hour === "number" ? settings.schedule_hour : 19;
  const currentMinute =
    typeof settings.schedule_minute === "number" ? settings.schedule_minute : 0;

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

  const allowedTimes = useMemo(() => getAllowedExecutionTimes(currentTz), [currentTz]);

  useEffect(() => {
    const updateClock = () => {
      try {
        const fmt = new Intl.DateTimeFormat("en-US", {
          timeZone: normalizeTimezone(currentTz),
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
        setCurrentTimeStr(fmt.format(new Date()));
      } catch {
        setCurrentTimeStr("");
      }
    };
    updateClock();
    const interval = setInterval(updateClock, 15000);
    return () => clearInterval(interval);
  }, [currentTz]);

  useEffect(() => {
    let mounted = true;
    fetch("/api/setup/github")
      .then((res) => res.json())
      .then((data) => {
        if (mounted && data) {
          setLocalDatabase(Boolean(data.localDatabase));
          setRepoInfo({
            detected: data.detected,
            owner: data.owner,
            repo: data.repo || "shortlisted",
            isUpstream: data.isUpstream,
            upstreamOwner: data.upstreamOwner || "anandanair",
            upstreamRepo: data.upstreamRepo || "shortlisted",
          });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadAppUpdateInfo = useCallback(async (refresh = false) => {
    setCheckingUpdates(true);
    try {
      const res = await fetch(`/api/system/app-update${refresh ? "?refresh=1" : ""}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: AppUpdateStatusResponse = await res.json();
        setAppUpdateInfo(json);
        if (refresh) {
          if (json.updateAvailable && json.latestRelease) {
            toast.info(`Update available: v${json.latestRelease.version}`);
          } else if (json.releaseError) {
            toast.error(json.releaseError);
          } else {
            toast.success(`You are on the latest version (v${json.currentVersion}).`);
          }
        }
      }
    } catch {
      if (refresh) toast.error("Could not reach GitHub to check for updates.");
    } finally {
      setCheckingUpdates(false);
    }
  }, []);

  const loadLocalScheduleStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/system/local-schedule", { cache: "no-store" });
      if (res.ok) setLocalSched(await res.json());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAppUpdateInfo(false);
    loadLocalScheduleStatus();
  }, [loadAppUpdateInfo, loadLocalScheduleStatus]);

  const handleSwitchAutomationMode = async (nextMode: AutomationMode) => {
    setSchedLoading(true);
    try {
      const res = await fetch("/api/system/local-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-mode", mode: nextMode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update automation mode.");
      }
      onChange("automation_mode", nextMode);
      await loadLocalScheduleStatus();
      toast.success(
        nextMode === "local"
          ? "Automatic schedule enabled on this computer."
          : nextMode === "github"
          ? "Switched to GitHub Cloud schedule."
          : "Automatic background runs paused."
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to switch automation mode.");
    } finally {
      setSchedLoading(false);
    }
  };

  const handleRunFullPipelineNow = async () => {
    setSchedLoading(true);
    try {
      const res = await fetch("/api/system/local-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run-now" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to start pipeline.");
      }
      toast.success(data.message || "Started full pipeline in background.");
    } catch (err: any) {
      toast.error(err?.message || "Could not start pipeline.");
    } finally {
      setSchedLoading(false);
    }
  };

  const handleSyncFork = async () => {
    if (!forkToken.trim()) return;
    setSyncingFork(true);
    try {
      const res = await fetch("/api/system/fork-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: forkToken.trim(),
          owner: appUpdateInfo?.forkStatus?.owner || repoInfo.owner,
          repo: appUpdateInfo?.forkStatus?.repo || repoInfo.repo,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to sync fork.");
      } else {
        toast.success(json.message || "Fork synced!");
        setForkToken("");
        await loadAppUpdateInfo(true);
      }
    } catch (err: any) {
      toast.error(err?.message || "Network error syncing fork.");
    } finally {
      setSyncingFork(false);
    }
  };

  const handleTimezoneChange = (newTz: string) => {
    const def = getDefaultScheduleTime(newTz);
    onChange("schedule_timezone", newTz);
    onChange("schedule_hour", def.hour);
    onChange("schedule_minute", def.minute);
  };

  const handleDetectBrowserTimezone = () => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimezone(detected)) {
        handleTimezoneChange(detected);
        toast.success(`Timezone set to ${detected}`);
      }
    } catch {
      toast.error("Could not detect your browser timezone.");
    }
  };

  const handleTimeSlotSelect = (value: string) => {
    const [hStr, mStr] = value.split(":");
    onChange("schedule_hour", parseInt(hStr, 10));
    onChange("schedule_minute", parseInt(mStr, 10));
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
          force: forceBypass,
          dryRun,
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

  const lastScrapedDisplay = useMemo(() => {
    if (!settings.last_scraped_at) return "Never";
    try {
      const d = new Date(settings.last_scraped_at);
      if (isNaN(d.getTime())) return "Never";
      return new Intl.DateTimeFormat("en-US", {
        timeZone: normalizeTimezone(currentTz),
        dateStyle: "medium",
        timeStyle: "short",
      }).format(d);
    } catch {
      return "Never";
    }
  }, [settings.last_scraped_at, currentTz]);

  const repoOwner = repoInfo.owner || repoInfo.upstreamOwner;
  const repoName = repoInfo.repo || repoInfo.upstreamRepo;
  const actionsUrl = `https://github.com/${repoOwner}/${repoName}/actions`;

  const activeAutomationMode: AutomationMode =
    settings.automation_mode ||
    (localSched?.enabled ? "local" : !repoInfo.isUpstream && !localDatabase ? "github" : "manual");

  return (
    <DemoLock note="Schedules and runs act on your own data, so they're turned off in demo mode.">
    <div className="space-y-5">
      <GitHubAutomationDialog
        open={githubDialogOpen}
        onOpenChange={setGithubDialogOpen}
        onConnected={() => {
          onChange("automation_mode", "github");
          void loadLocalScheduleStatus();
          toast.success("Daily runs now happen on GitHub.");
        }}
        llmModel={settings.llm_model || undefined}
        llmProvider={settings.llm_provider || undefined}
        llmTier={(settings.llm_tier as "free" | "paid" | undefined) || undefined}
      />
      <SettingsSectionHeader
        title="Schedule & limits"
        description="Control when Shortlisted runs automatically, daily AI limits, manual tasks, and app updates."
        action={
          onNavigateToLogs ? (
            <button
              type="button"
              onClick={onNavigateToLogs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              <span>View run history</span>
              <ArrowRight className="size-3.5 text-muted-foreground" />
            </button>
          ) : undefined
        }
      />

      {/* Row 1: Automatic Schedule (7 cols) + App Updates (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <SettingsCard className="lg:col-span-7 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Automatic schedule</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Choose where daily scraping, scoring, and resume tailoring run.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={schedLoading || (localSched !== null && !localSched.supported)}
              onClick={() => handleSwitchAutomationMode("local")}
              aria-pressed={activeAutomationMode === "local"}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                activeAutomationMode === "local"
                  ? "border-primary bg-primary-soft/45 ring-1 ring-primary/20"
                  : "border-border bg-card hover:bg-muted/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <Laptop className="size-4 text-primary" />
                {activeAutomationMode === "local" && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-foreground">On this computer</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                Runs quietly in the background.
              </p>
            </button>

            <button
              type="button"
              disabled={schedLoading || localDatabase}
              title={localDatabase ? "Running in the cloud with GitHub needs your data in the cloud." : undefined}
              onClick={() =>
                // No fork connected yet: walk through the guided GitHub setup first.
                !settings.github_repo_owner && repoInfo.isUpstream
                  ? setGithubDialogOpen(true)
                  : handleSwitchAutomationMode("github")
              }
              aria-pressed={activeAutomationMode === "github"}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                activeAutomationMode === "github"
                  ? "border-primary bg-primary-soft/45 ring-1 ring-primary/20"
                  : "border-border bg-card hover:bg-muted/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <GitFork className="size-4 text-foreground-secondary" />
                {activeAutomationMode === "github" && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-foreground">GitHub Cloud</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                {localDatabase ? (
                  <span className="inline-flex items-center gap-1">
                    <Lock className="size-3" /> Needs your data in the cloud.
                  </span>
                ) : (
                  "24/7 runs via your GitHub fork."
                )}
              </p>
            </button>

            <button
              type="button"
              disabled={schedLoading}
              onClick={() => handleSwitchAutomationMode("manual")}
              aria-pressed={activeAutomationMode === "manual"}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-50 ${
                activeAutomationMode === "manual"
                  ? "border-primary bg-primary-soft/45 ring-1 ring-primary/20"
                  : "border-border bg-card hover:bg-muted/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <PauseCircle className="size-4 text-muted-foreground" />
                {activeAutomationMode === "manual" && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground-secondary">
                    Paused
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-foreground">Manual only</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                Run tasks yourself whenever ready.
              </p>
            </button>
          </div>

          <div className="border-t border-border pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
                  <Globe className="size-3.5 text-muted-foreground" />
                  <span>Timezone</span>
                </label>
                <button
                  type="button"
                  onClick={handleDetectBrowserTimezone}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  <MapPin className="size-3" />
                  <span>Detect</span>
                </button>
              </div>
              <AppSelect
                value={currentTz}
                onValueChange={handleTimezoneChange}
                aria-label="Time zone"
                options={[
                  ...(!COMMON_TIMEZONES.some((tz) => tz.value === currentTz)
                    ? [{ value: currentTz, label: currentTz }]
                    : []),
                  ...COMMON_TIMEZONES.map((tz) => ({ value: tz.value, label: tz.label })),
                ]}
              />
              {currentTimeStr && (
                <p className="text-[11px] text-muted-foreground">
                  Local time: <span className="font-medium text-foreground-secondary">{currentTimeStr}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
                <Clock className="size-3.5 text-muted-foreground" />
                <span>Daily run time</span>
              </label>
              <AppSelect
                value={`${currentHour}:${currentMinute}`}
                onValueChange={handleTimeSlotSelect}
                aria-label="Daily run time"
                options={allowedTimes.map((slot) => ({
                  value: `${slot.hour24}:${slot.minute}`,
                  label: `${slot.label}${slot.isRecommended ? " (Recommended)" : ""}`,
                }))}
              />
              <p className="text-[11px] text-muted-foreground">
                Last scan: <span className="font-medium text-foreground-secondary">{lastScrapedDisplay}</span>
              </p>
            </div>
          </div>
        </SettingsCard>

        {/* App Updates Card */}
        <SettingsCard className="lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">App updates</h3>
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground-secondary">
                  v{appUpdateInfo?.currentVersion || "2.1.0"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {appUpdateInfo?.installMode === "vercel"
                  ? "Hosted on Vercel"
                  : appUpdateInfo?.installMode === "electron"
                  ? "Desktop app"
                  : appUpdateInfo?.installMode === "portable"
                  ? "Portable app"
                  : appUpdateInfo?.installMode === "git"
                  ? "Installed locally via Git"
                  : "Installed locally"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadAppUpdateInfo(true)}
              disabled={checkingUpdates}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`size-3.5 ${checkingUpdates ? "animate-spin" : ""}`} />
              <span>{checkingUpdates ? "Checking..." : "Check for updates"}</span>
            </button>

            {appUpdateInfo?.updateAvailable && appUpdateInfo.latestRelease ? (
              <Link
                href="/whats-new"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                <Download className="size-3.5" />
                <span>See v{appUpdateInfo.latestRelease.version} and update</span>
              </Link>
            ) : (
              <Link
                href="/whats-new"
                className="text-xs font-semibold text-primary hover:underline"
              >
                What&apos;s new
              </Link>
            )}
          </div>

          {/* GitHub Repository & Fork Sync */}
          <SettingsDisclosure
            label="GitHub repository & fork sync"
            hint={
              repoInfo.isUpstream
                ? "Not forked"
                : appUpdateInfo?.forkStatus?.isBehind
                ? `${appUpdateInfo.forkStatus.behindBy} behind`
                : "In sync"
            }
          >
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-foreground-secondary">
                  {repoOwner}/{repoName}
                </span>
                <a
                  href={actionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <span>GitHub Actions</span>
                  <ExternalLink className="size-3" />
                </a>
              </div>

              {!repoInfo.isUpstream && appUpdateInfo?.forkStatus?.isBehind && (
                <div className="space-y-2 border-t border-border pt-2.5">
                  <p className="text-muted-foreground">
                    Your fork is {appUpdateInfo.forkStatus.behindBy} commit(s) behind upstream.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={forkToken}
                      onChange={(e) => setForkToken(e.target.value)}
                      placeholder="GitHub token (repo + workflow)"
                      className="flex-1 rounded-xl border border-input bg-card px-3 py-1.5 text-xs text-foreground placeholder:text-subtle-foreground"
                    />
                    <button
                      type="button"
                      onClick={handleSyncFork}
                      disabled={syncingFork || !forkToken.trim()}
                      className="rounded-xl bg-inverse px-3 py-1.5 text-xs font-semibold text-inverse-foreground hover:bg-inverse-hover disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {syncingFork ? "Syncing..." : "Sync fork"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </SettingsDisclosure>
        </SettingsCard>
      </div>

      {/* Row 2: Daily Limits (7 cols) + Estimated Usage & Cost (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <SettingsCard className="lg:col-span-7 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Daily AI limits</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set how many jobs to score and how many resumes to tailor each day.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-foreground">Jobs scored / day</span>
                <span className="font-mono text-primary tabular-nums">{dailyJobs}</span>
              </div>
              <input
                type="range"
                min={1}
                max={60}
                step={1}
                aria-label="Jobs scored per day"
                value={dailyJobs}
                onChange={(e) => handleDailyJobsChange(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>1</span>
                <span>12 recommended</span>
                <span>60</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Up to a quarter goes to double-checking jobs your filters skipped.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-foreground">Resumes tailored / day</span>
                <span className="font-mono text-primary tabular-nums">{dailyResumes}</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                aria-label="Resumes tailored per day"
                value={dailyResumes}
                onChange={(e) => handleDailyResumesChange(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>1</span>
                <span>2 recommended</span>
                <span>12</span>
              </div>
            </div>
          </div>

          {/* Per-board scraping limits tucked inside Advanced */}
          <SettingsDisclosure
            label="Per-board scraping limits"
            hint={`~${totalDailyScraped} jobs/day collected`}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {isLinkedinActive && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>LinkedIn / day</span>
                      <span className="font-mono tabular-nums">{dailyScrapeLinkedin}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={HARD_SAFETY_SCRAPE_MAX}
                      step={1}
                      aria-label="LinkedIn jobs per day"
                      value={dailyScrapeLinkedin}
                      onChange={(e) => handleDailyScrapeLinkedinChange(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                )}

                {isCfActive && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>MyCareersFuture / day</span>
                      <span className="font-mono tabular-nums">{dailyScrapeCf}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={HARD_SAFETY_SCRAPE_MAX}
                      step={1}
                      aria-label="MyCareersFuture jobs per day"
                      value={dailyScrapeCf}
                      onChange={(e) => handleDailyScrapeCfChange(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                )}

                {isRemoteOkActive && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>RemoteOK / day</span>
                      <span className="font-mono tabular-nums">{dailyScrapeRemoteOk}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={HARD_SAFETY_SCRAPE_MAX}
                      step={1}
                      aria-label="RemoteOK jobs per day"
                      value={dailyScrapeRemoteOk}
                      onChange={(e) => handleDailyScrapeRemoteOkChange(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                )}

                {isAtsActive && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Company pages / day</span>
                      <span className="font-mono tabular-nums">{dailyScrapeAts}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={HARD_SAFETY_SCRAPE_MAX}
                      step={1}
                      aria-label="Company career pages jobs per day"
                      value={dailyScrapeAts}
                      onChange={(e) => handleDailyScrapeAtsChange(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                Capped at {HARD_SAFETY_SCRAPE_MAX} jobs/day per source to avoid rate limits.
                {totalDailyScraped > dailyJobs
                  ? ` When more than ${dailyJobs} jobs are collected, newest listings are scored first.`
                  : " All newly collected jobs fit within your daily scoring limit."}
              </p>
            </div>
          </SettingsDisclosure>
        </SettingsCard>

        {/* Estimated Cost & Usage Card */}
        <SettingsCard className="lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Estimated monthly cost</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {activeModel.name} &middot;{" "}
                {costCalc.isCustomPricing
                  ? "Custom pricing"
                  : isFreeTier
                  ? "Free tier"
                  : "Pay-as-you-go"}
              </p>
            </div>
            <span className="text-lg font-bold text-primary font-mono tabular-nums">
              {costCalc.formattedCost}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Daily AI requests</span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                ~{costCalc.dailyCalls}
                {costCalc.rpdCap ? ` / ${costCalc.rpdCap} free limit` : " / day"}
              </span>
            </div>

            {costCalc.rpdCap && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full transition-all duration-300 ${
                    costCalc.isOverRpdQuota
                      ? "bg-danger"
                      : costCalc.isBufferLow
                      ? "bg-warning"
                      : "bg-success"
                  }`}
                  style={{ width: `${Math.min(100, costCalc.rpdUsagePercent)}%` }}
                />
              </div>
            )}
          </div>

          {costCalc.isOverRpdQuota ? (
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft p-3 text-xs text-danger-soft-foreground">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-danger" />
              <span>
                Exceeds the free daily limit (~{costCalc.rpdCap} requests/day). Lower your daily limits or switch to a paid key.
              </span>
            </div>
          ) : costCalc.isBufferLow ? (
            <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-warning" />
              <span>
                Close to the free daily limit (~{costCalc.bufferRemaining} requests left). Keep about a fifth free for
                retries and things you do yourself, like cover letters and answers.
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CheckCircle2 className="size-4 shrink-0 text-success" />
              <span>Comfortably within safe daily rate limits.</span>
            </div>
          )}

          <SettingsDisclosure label="Usage & token details">
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Daily breakdown</span>
                <span className="font-mono text-foreground-secondary">
                  {costCalc.triageCalls} filter + {costCalc.scoringCalls} score +{" "}
                  {costCalc.tailoringCalls} tailor
                </span>
              </div>
              <div className="flex justify-between">
                <span>Estimated monthly tokens</span>
                <span className="font-mono text-foreground-secondary">
                  ~{(costCalc.totalTokens / 1_000_000).toFixed(2)}M
                </span>
              </div>
              <div className="flex justify-between">
                <span>Wait between AI requests</span>
                <span className="font-mono text-foreground-secondary">
                  {settings.llm_request_delay_seconds}s
                </span>
              </div>
              <p className="pt-1 text-[11px] text-subtle-foreground">
                These are daily limits wherever Shortlisted runs. Each run only does what&apos;s left for the day. Cover
                letters, answers, outreach and interview prep use AI only when you click them.
              </p>
            </div>
          </SettingsDisclosure>
        </SettingsCard>
      </div>

      {/* Row 3: Manual Runs */}
      <SettingsCard className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Run tasks manually</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Start any background task right now on your computer and watch its live progress.
            </p>
          </div>

          {localSched?.supported && (
            <button
              type="button"
              onClick={handleRunFullPipelineNow}
              disabled={schedLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
            >
              <Play className="size-3.5 fill-current" />
              <span>Run full pipeline</span>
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

        <SettingsDisclosure label="Advanced run options & schedule details">
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 font-medium text-foreground-secondary cursor-pointer">
                <Checkbox
                  checked={forceBypass}
                  onCheckedChange={(checked) => setForceBypass(checked)}
                />
                <span>Ignore daily limits &amp; schedule checks</span>
              </label>

              <label className="inline-flex items-center gap-2 font-medium text-foreground-secondary cursor-pointer">
                <Checkbox
                  checked={dryRun}
                  onCheckedChange={(checked) => setDryRun(checked)}
                />
                <span>Dry run (preview without saving)</span>
              </label>
            </div>

            <div className="border-t border-border pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {WORKFLOWS.map((wf) => (
                <div
                  key={wf.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2"
                >
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {wf.cron}
                  </span>
                  <a
                    href={`https://github.com/${repoOwner}/${repoName}/actions/workflows/${wf.id}`}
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
          </div>
        </SettingsDisclosure>
      </SettingsCard>

      <RunReportPanel target={reportTarget} onClose={() => setReportTarget(null)} />
    </div>
    </DemoLock>
  );
}
