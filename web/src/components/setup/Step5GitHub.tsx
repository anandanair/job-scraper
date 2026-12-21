"use client";

import React, { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { DEFAULT_DAILY_JOBS, DEFAULT_DAILY_RESUMES } from "@/lib/setup/setupSteps";
import {
  Bot,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  ArrowRight,
  Clock,
  Sparkles,
  Info,
  ArrowLeft,
  GitFork,
  Zap,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  Layers,
  ChevronDown,
  ChevronUp,
  Sliders,
  Calculator,
  AlertTriangle,
} from "lucide-react";
import {
  ModelDefinition,
  CostCalculationOptions,
  calculateMonthlyCost,
  estimateScrapeTriageCalls,
  resolveModelCatalogEntry,
  TAILORING_CALLS_PER_RESUME,
} from "@/lib/setup/modelCatalog";

interface Step5GitHubProps {
  onBack: () => void;
  /** connected is true once the token sync to the user's fork succeeded. */
  onFinish: (result?: { connected: boolean }) => void;
  /** Shown inside GitHubAutomationDialog: hides the page header and uses a dialog-style footer. */
  embedded?: boolean;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTier?: "free" | "paid";
  llmProvider?: string;
  initialJobsPerDay?: number;
  initialResumesPerDay?: number;
}

interface GitRepoInfo {
  detected: boolean;
  owner?: string | null;
  repo: string;
  isUpstream: boolean;
  upstreamOwner: string;
  upstreamRepo: string;
}

export function Step5GitHub({
  onBack,
  onFinish,
  supabaseUrl = "",
  supabaseServiceRoleKey = "",
  llmApiKey = "",
  llmModel = "gemini-3.8-flash",
  llmTier = "free",
  llmProvider = "gemini",
  initialJobsPerDay,
  initialResumesPerDay,
  embedded = false,
}: Step5GitHubProps) {
  // --- Setup Mode State ---
  const [setupMode, setSetupMode] = useState<"auto" | "manual">("auto");

  // --- Auto-detect Git Repo Info ---
  const [repoInfo, setRepoInfo] = useState<GitRepoInfo>({
    detected: false,
    owner: null,
    repo: "shortlisted",
    isUpstream: true,
    upstreamOwner: "anandanair",
    upstreamRepo: "shortlisted",
  });
  const [isLoadingRepo, setIsLoadingRepo] = useState(true);

  // --- Model & Tier Definition ---
  const activeModelDef = useMemo<ModelDefinition>(() => {
    return resolveModelCatalogEntry(llmProvider, llmModel);
  }, [llmProvider, llmModel]);

  const isFreeTier = llmTier === "free" && activeModelDef.supportsFreeTier;

  // Maximum limits based on model free tier quota (RPD)
  // Scoring = 1 call, Tailoring = 3 calls
  const maxFreeRpd = activeModelDef.freeRpd || 500;

  // --- Daily Volume Sliders ---
  // Defaults to initial values from Step 2 or 10 jobs/day & 2 resumes/day
  const [jobsPerDay, setJobsPerDay] = useState(() => initialJobsPerDay || DEFAULT_DAILY_JOBS);
  const [resumesPerDay, setResumesPerDay] = useState(() => initialResumesPerDay || DEFAULT_DAILY_RESUMES);
  const [costOptions, setCostOptions] = useState<CostCalculationOptions | undefined>(undefined);

  // Computed batch limits per run (both run every 4 hours = 6 runs/day)
  const jobsPerRun = Math.max(1, Math.ceil(jobsPerDay / 6));
  const resumesPerRun = Math.max(1, Math.ceil(resumesPerDay / 6));

  // Cost & Rate-limit calculations
  const costCalc = useMemo(() => {
    return calculateMonthlyCost(activeModelDef, llmTier, jobsPerDay, resumesPerDay, costOptions);
  }, [activeModelDef, llmTier, jobsPerDay, resumesPerDay, costOptions]);

  const triageCalls = useMemo(() => estimateScrapeTriageCalls(costOptions?.triage), [costOptions]);

  // Dynamic slider limits (accounting for Stage 1 scrape triage calls)
  const maxJobsAllowed = useMemo(() => {
    if (!isFreeTier) return 100;
    const availableForJobs = Math.max(1, maxFreeRpd - triageCalls - Math.ceil(resumesPerDay * TAILORING_CALLS_PER_RESUME));
    return Math.min(availableForJobs, 60);
  }, [isFreeTier, maxFreeRpd, triageCalls, resumesPerDay]);

  const maxResumesAllowed = useMemo(() => {
    if (!isFreeTier) return 20;
    const availableForResumes = Math.max(0, Math.floor((maxFreeRpd - triageCalls - jobsPerDay) / TAILORING_CALLS_PER_RESUME));
    return Math.min(Math.max(1, availableForResumes), 10);
  }, [isFreeTier, maxFreeRpd, triageCalls, jobsPerDay]);

  // Adjust sliders if current selection exceeds dynamic cap
  useEffect(() => {
    if (jobsPerDay > maxJobsAllowed) {
      setJobsPerDay(maxJobsAllowed);
    }
  }, [maxJobsAllowed, jobsPerDay]);

  useEffect(() => {
    if (resumesPerDay > maxResumesAllowed) {
      setResumesPerDay(maxResumesAllowed);
    }
  }, [maxResumesAllowed, resumesPerDay]);

  // Load existing batch preferences from app_settings on mount
  useEffect(() => {
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) {
          const s = data.settings;
          if (typeof s.max_jobs_per_search?.daily_jobs === "number") {
            setJobsPerDay(s.max_jobs_per_search.daily_jobs);
          } else if (s.jobs_to_score_per_run && !initialJobsPerDay) {
            setJobsPerDay(s.jobs_to_score_per_run * 6);
          }
          if (typeof s.max_jobs_per_search?.daily_resumes === "number") {
            setResumesPerDay(s.max_jobs_per_search.daily_resumes);
          } else if (s.jobs_to_customize_per_run && !initialResumesPerDay) {
            setResumesPerDay(s.jobs_to_customize_per_run * 6);
          }
          const sources: string[] = Array.isArray(s.scraping_sources) ? s.scraping_sources : ["linkedin"];
          const lQueries: string[] = Array.isArray(s.linkedin_search_queries) ? s.linkedin_search_queries : [];
          const cfQueries: string[] =
            Array.isArray(s.careers_future_search_queries) && s.careers_future_search_queries.length > 0
              ? s.careers_future_search_queries
              : lQueries;
          setCostOptions({
            searchMode: s.job_search_mode || "get_hired_fast",
            triage: {
              linkedinActive: sources.includes("linkedin"),
              linkedinDailyScrape: s.max_jobs_per_search?.daily_scrape_linkedin ?? 15,
              linkedinQueryCount: lQueries.length,
              careersFutureActive: sources.includes("careers_future"),
              careersFutureDailyScrape: s.max_jobs_per_search?.daily_scrape_careers_future ?? 15,
              careersFutureQueryCount: cfQueries.length,
            },
          });
        }
      })
      .catch(() => {});
  }, [initialJobsPerDay, initialResumesPerDay]);

  // Save batch limits to Supabase
  const persistBatchLimits = async (scoreBatch: number, customizeBatch: number) => {
    try {
      const currentRes = await fetch("/api/settings");
      const currentData = currentRes.ok ? await currentRes.json() : null;
      const existingSettings = currentData?.settings || {};

      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobs_to_score_per_run: scoreBatch,
          jobs_to_customize_per_run: customizeBatch,
          max_jobs_per_search: {
            ...(existingSettings.max_jobs_per_search || {}),
            daily_jobs: jobsPerDay,
            daily_resumes: resumesPerDay,
          },
        }),
      });
    } catch (err) {
      console.warn("Could not persist batch settings:", err);
    }
  };

  // --- 1-Click Sync State ---
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "authenticating" | "forking" | "encrypting" | "success" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    username: string;
    targetRepo: string;
    forkCreated: boolean;
    repoUrl: string;
    actionsEnabled?: boolean;
    workflowDispatched?: boolean;
    localRemoteUpdated?: boolean;
  } | null>(null);

  // --- Manual Mode State ---
  const [manualUsername, setManualUsername] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showHousekeeping, setShowHousekeeping] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetch("/api/setup/github")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data) {
          setRepoInfo(data);
          if (data.owner && !data.isUpstream) {
            setManualUsername(data.owner);
          }
        }
      })
      .catch((err) => console.warn("Failed to check git info:", err))
      .finally(() => {
        if (isMounted) setIsLoadingRepo(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Copy helper
  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // 1-Click Auto-Fork & Sync Handler
  const handleAutoSync = async () => {
    const trimmedToken = tokenInput.trim();
    if (!trimmedToken) {
      setSyncError("Please enter your GitHub Personal Access Token.");
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    setSyncStatus("authenticating");

    // Persist volume batch limits to database
    await persistBatchLimits(jobsPerRun, resumesPerRun);

    try {
      const res = await fetch("/api/setup/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: trimmedToken,
          supabaseUrl,
          supabaseServiceRoleKey,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to sync secrets to GitHub.");
      }

      setSyncResult({
        username: data.username,
        targetRepo: data.targetRepo,
        forkCreated: data.forkCreated,
        repoUrl: data.repoUrl,
        actionsEnabled: data.actionsEnabled,
        workflowDispatched: data.workflowDispatched,
        localRemoteUpdated: data.localRemoteUpdated,
      });
      setSyncStatus("success");
    } catch (err: any) {
      setSyncStatus("error");
      toast.error(err.message || "An unexpected error occurred while syncing with GitHub.");
    } finally {
      setIsSyncing(false);
    }
  };

  // Handle Finish button
  const handleCompleteSetup = async () => {
    await persistBatchLimits(jobsPerRun, resumesPerRun);
    onFinish({ connected: syncStatus === "success" });
  };

  const tokenCreationUrl =
    "https://github.com/settings/tokens/new?scopes=repo,workflow&description=Shortlisted+Automation";

  const effectiveForkOwner =
    syncResult?.username || manualUsername.trim() || (repoInfo.owner && !repoInfo.isUpstream ? repoInfo.owner : "your-username");

  const manualSecretsUrl = `https://github.com/${effectiveForkOwner}/${repoInfo.repo}/settings/secrets/actions/new`;

  const secretsList = [
    {
      name: "SUPABASE_URL",
      value: supabaseUrl || "https://your-project.supabase.co",
      description: "Database REST endpoint from Step 1",
    },
    {
      name: "SUPABASE_SERVICE_ROLE_KEY",
      value: supabaseServiceRoleKey || "your-supabase-service-role-key",
      description: "Database admin service role key from Step 1",
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className={embedded ? "hidden" : undefined}>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-soft text-primary-soft-foreground text-[11px] font-bold mb-2">
          <Bot className="w-3.5 h-3.5" />
          Step 6: Cloud Scheduling & Rate-Limit Quotas
        </div>
        <h2 className="text-xl font-bold text-foreground tracking-tight">
          Calibrate Daily Volumes & Connect GitHub Actions
        </h2>
        <p className="text-xs text-muted-foreground mt-1 max-w-3xl">
          Set how many jobs to score and customize each day within your AI provider's safety limits. Your scheduled cloud workflows will automatically run on autopilot without needing your computer on.
        </p>
      </div>

      {/* 2. Volume & Quota Rate-Limit Sliders */}
      <div className="bg-gradient-to-br from-primary-soft/70 via-card to-muted rounded-2xl border border-primary-border p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-primary-border/70 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary text-primary-foreground rounded-xl shadow-xs">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-foreground">
                Daily Workload & Rate-Limit Guardrails
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Calibrated for <span className="font-semibold text-foreground-secondary">{activeModelDef.name}</span> (
                <span className={isFreeTier ? "text-success-soft-foreground font-bold" : "text-primary-soft-foreground font-bold"}>
                  {isFreeTier ? `Free Tier • Max ${maxFreeRpd} calls/day` : "Paid Tier"}
                </span>
                )
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-xs font-bold text-foreground font-mono">
              {costCalc.dailyCalls} / {isFreeTier ? `${maxFreeRpd} max requests/day` : "day"}
            </span>
            <p className="text-[11px] text-muted-foreground">
              {isFreeTier ? (
                <span className="text-success font-semibold">100% Free Tier Guaranteed</span>
              ) : (
                <span className="text-primary font-semibold">{costCalc.formattedCost}</span>
              )}
            </p>
          </div>
        </div>

        {/* Sliders Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Slider 1: Jobs Scored / Day */}
          <div className="bg-card p-4 rounded-xl border border-border shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-foreground-secondary">
              <span>Jobs Scored / Day</span>
              <span className="font-bold text-primary font-mono bg-primary-soft px-2 py-0.5 rounded text-xs">
                {jobsPerDay} jobs/day
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={maxJobsAllowed}
              step={1}
              value={jobsPerDay}
              onChange={(e) => setJobsPerDay(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
            />
            <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
              <span>1 job/day</span>
              <span className="text-primary font-semibold">{jobsPerRun} per run (6x/day)</span>
              <span>{maxJobsAllowed} max</span>
            </div>
            <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
              Runs every 4 hours. Evaluates <strong>{jobsPerRun} jobs per run</strong> to meet your {jobsPerDay} daily goal.
            </p>
          </div>

          {/* Slider 2: Resumes Tailored / Day */}
          <div className="bg-card p-4 rounded-xl border border-border shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-foreground-secondary">
              <span>Resumes Tailored / Day</span>
              <span className="font-bold text-primary font-mono bg-primary-soft px-2 py-0.5 rounded text-xs">
                {resumesPerDay} resumes/day
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={maxResumesAllowed}
              step={1}
              value={resumesPerDay}
              onChange={(e) => setResumesPerDay(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
            />
            <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
              <span>1 resume</span>
              <span className="text-primary font-semibold">{resumesPerRun} per run (6x/day)</span>
              <span>{maxResumesAllowed} max</span>
            </div>
            <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
              Runs every 4 hours. Generates up to <strong>{resumesPerRun} customized PDF resumes per run</strong>.
            </p>
          </div>
        </div>

        {/* Free Quota Safety Meter */}
        {isFreeTier && (
          <div className="p-3 bg-success-soft/80 rounded-xl border border-success-border flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-success-soft-foreground">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
              <span>
                <strong>Rate-Limit Safe:</strong> Consumes {costCalc.dailyCalls} of {maxFreeRpd} daily requests. Safe buffer of {costCalc.bufferRemaining} calls remaining.
              </span>
            </div>
            <span className="font-bold font-mono text-[11px] text-success-soft-foreground shrink-0">
              {costCalc.rpdUsagePercent}% utilized
            </span>
          </div>
        )}
      </div>

      {/* 3. Scheduled Jobs Architecture Overview (No YAML filenames) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-foreground-secondary flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-primary" />
            Configured Cloud Automations (Calibrated to Your Daily Volumes)
          </h3>
          <span className="text-[11px] font-medium text-success-soft-foreground bg-success-soft border border-success-border px-2.5 py-0.5 rounded-full">
            ● 24/7 Cloud Actions Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Job 1: Scraper */}
          <div className="p-4 bg-card rounded-xl border border-border shadow-xs flex flex-col justify-between space-y-2">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-soft text-blue-soft-foreground border border-blue-border">
                  Discovery & Scraping
                </span>
                <span className="text-[11px] font-bold text-blue-soft-foreground">Once Daily</span>
              </div>
              <h4 className="text-xs font-bold text-foreground">Autonomous Job Scraper</h4>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Discovers all postings published over the past 24 hours on LinkedIn & MyCareersFuture matching your target keywords.
              </p>
            </div>
            <p className="text-[10px] font-bold text-muted-foreground pt-2 border-t border-border">
              Runs Daily at 7:00 PM SGT
            </p>
          </div>

          {/* Job 2: Match Scorer */}
          <div className="p-4 bg-card rounded-xl border border-border shadow-xs flex flex-col justify-between space-y-2">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary-soft text-primary-soft-foreground border border-primary-border">
                  AI Evaluation
                </span>
                <span className="text-[11px] font-bold text-primary-soft-foreground">Every 4 Hours</span>
              </div>
              <h4 className="text-xs font-bold text-foreground">AI Job Match Scorer</h4>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Evaluates incoming jobs against your Master Resume using Gemini to calculate match scores (0–100) and missing skills.
              </p>
            </div>
            <p className="text-[10px] font-bold text-primary-soft-foreground pt-2 border-t border-border">
              Scores {jobsPerRun} jobs/run &bull; {jobsPerDay} total/day
            </p>
          </div>

          {/* Job 3: Resume Tailoring */}
          <div className="p-4 bg-card rounded-xl border border-border shadow-xs flex flex-col justify-between space-y-2">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-soft text-purple-soft-foreground border border-purple-border">
                  Smart Tailoring
                </span>
                <span className="text-[11px] font-bold text-purple-soft-foreground">Every 4 Hours</span>
              </div>
              <h4 className="text-xs font-bold text-foreground">Resume Tailoring Engine</h4>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Autonomously drafts custom ATS resumes in PDF format for high-matching jobs (≥ 75%) with your active styling.
              </p>
            </div>
            <p className="text-[10px] font-bold text-purple-soft-foreground pt-2 border-t border-border">
              Tailors up to {resumesPerRun} resumes/run &bull; {resumesPerDay} total/day
            </p>
          </div>
        </div>

        {/* Housekeeping Dropdown */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowHousekeeping(!showHousekeeping)}
            className="text-[11px] font-semibold text-muted-foreground hover:text-foreground-secondary inline-flex items-center gap-1 transition"
          >
            <span>Secondary / Maintenance Automation (Daily Cleanup)</span>
            {showHousekeeping ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showHousekeeping && (
            <div className="mt-2 p-3 bg-muted rounded-xl border border-border text-xs flex items-center justify-between animate-in fade-in duration-150">
              <div>
                <p className="font-semibold text-foreground-secondary">Database Lifecycle & Stale Job Manager</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Archives expired postings and maintains optimal query speeds. Runs daily at 1:00 AM SGT. (Not required for initial launch).
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-1 rounded bg-border text-foreground-secondary shrink-0">
                Housekeeping
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 4. GitHub Setup Tabs (1-Click Auto vs Manual) */}
      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm space-y-4">
        {/* Tab switch header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-border gap-3">
          <div>
            <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-success" />
              Configure Cloud Repository Secrets (Only 2 Secrets Required)
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Your AI Model and API Key are loaded dynamically from Supabase, so GitHub only needs database connection credentials.
            </p>
          </div>

          <div className="inline-flex p-1 bg-surface-raised rounded-xl shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSetupMode("auto")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                setupMode === "auto"
                  ? "bg-card text-primary-soft-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              1-Click Auto-Fork & Sync
            </button>
            <button
              type="button"
              onClick={() => setSetupMode("manual")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                setupMode === "manual"
                  ? "bg-card text-primary-soft-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Manual Copy & Paste
            </button>
          </div>
        </div>

        {/* Mode A: 1-Click Automated Sync */}
        {setupMode === "auto" && (
          <div className="space-y-4">
            {/* Repository Info Callout */}
            <div className="p-3.5 rounded-xl bg-primary-soft/70 border border-primary-border flex items-start gap-3 text-xs">
              <GitFork className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-primary-soft-foreground">
                  {repoInfo.isUpstream
                    ? "Template Repository Detected"
                    : `Personal Fork Connected: ${repoInfo.owner}/${repoInfo.repo}`}
                </p>
                <p className="text-[11px] text-primary-soft-foreground mt-0.5">
                  {repoInfo.isUpstream
                    ? `You are currently on the upstream template (${repoInfo.upstreamOwner}/${repoInfo.upstreamRepo}). 1-Click Sync will automatically create your personal fork and configure your secrets.`
                    : `Secrets will be synced directly to your fork (${repoInfo.owner}/${repoInfo.repo}) where your scheduled workflows run.`}
                </p>
              </div>
            </div>

            {/* Token Generation & Input Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-foreground-secondary flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-primary" />
                  GitHub Personal Access Token
                </label>
                <a
                  href={tokenCreationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-bold text-primary hover:text-primary-soft-foreground inline-flex items-center gap-1 underline"
                >
                  <span>Generate Token on GitHub (Pre-filled scope)</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={showToken ? "text" : "password"}
                    value={tokenInput}
                    onChange={(e) => {
                      setTokenInput(e.target.value);
                      setSyncError(null);
                    }}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full px-3.5 py-2.5 bg-muted border border-border-strong rounded-xl text-xs font-mono text-foreground focus:bg-card focus:ring-2 focus:ring-primary focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="absolute right-3 top-2.5 text-xs text-subtle-foreground hover:text-muted-foreground font-semibold"
                  >
                    {showToken ? "Hide" : "Show"}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAutoSync}
                  disabled={isSyncing || !tokenInput.trim()}
                  className="px-5 py-2.5 bg-primary hover:bg-primary/90 disabled:bg-border-strong text-primary-foreground rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition shrink-0"
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Syncing...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" />
                      <span>Auto-Fork & Sync Secrets</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Requires both <code className="bg-surface-raised px-1 py-0.5 rounded text-foreground-secondary font-mono">repo</code> and <code className="bg-surface-raised px-1 py-0.5 rounded text-foreground-secondary font-mono">workflow</code> scopes (pre-selected in the link above) so fork syncs can also update GitHub Actions workflows. Token is never stored on disk.
              </p>
            </div>

            {/* Error Message */}
            {syncError && (
              <div className="p-3.5 rounded-xl bg-danger-soft border border-danger-border text-danger-soft-foreground text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Sync Failed</p>
                  <p className="mt-0.5">{syncError}</p>
                </div>
              </div>
            )}

            {/* Success Results Banner */}
            {syncStatus === "success" && syncResult && (
              <div className="p-4 rounded-xl bg-success-soft border border-success-border text-xs space-y-2 animate-in fade-in duration-200">
                <div className="flex items-center gap-2 font-bold text-success-soft-foreground">
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  <span>Cloud Automation Ready on GitHub!</span>
                </div>
                <div className="space-y-1 text-success-soft-foreground text-[11px] pl-6">
                  {syncResult.forkCreated && (
                    <p>✓ Created personal fork: <span className="font-mono font-bold">{syncResult.targetRepo}</span></p>
                  )}
                  <p>✓ Encrypted & pushed <span className="font-mono font-bold">SUPABASE_URL</span></p>
                  <p>✓ Encrypted & pushed <span className="font-mono font-bold">SUPABASE_SERVICE_ROLE_KEY</span></p>
                  <p>✓ Configured workload: <span className="font-bold">{jobsPerRun} jobs & {resumesPerRun} resumes per run</span></p>
                  {syncResult.localRemoteUpdated && (
                    <p>✓ Local git remote origin linked to your personal fork</p>
                  )}
                  {syncResult.actionsEnabled && (
                    <p>✓ Enabled GitHub Actions & scheduled automation workflows</p>
                  )}
                  {syncResult.workflowDispatched ? (
                    <p className="font-semibold text-success-soft-foreground">
                      ✓ Triggered Daily Job Scraper initial run (scraping jobs in background...)
                    </p>
                  ) : (
                    <p>✓ Automated schedule active (daily at 7:00 PM SGT)</p>
                  )}
                </div>
                <div className="pt-2 pl-6 flex items-center gap-3">
                  <a
                    href={`${syncResult.repoUrl}/actions`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-success hover:bg-success/90 text-success-foreground rounded-lg font-bold text-[11px] shadow-xs transition"
                  >
                    <span>View Live Runs on GitHub Actions</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode B: Manual Copy & Paste Setup */}
        {setupMode === "manual" && (
          <div className="space-y-4">
            {/* Step 1: Fork Link */}
            <div className="p-4 bg-muted rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <GitFork className="w-5 h-5 text-primary shrink-0" />
                <div>
                  <p className="font-bold text-foreground">Step 1: Fork the Repository to your GitHub Account</p>
                  <p className="text-[11px] text-muted-foreground">
                    If you haven't forked yet, create a copy under your personal GitHub profile.
                  </p>
                </div>
              </div>
              <a
                href={`https://github.com/${repoInfo.upstreamOwner}/${repoInfo.upstreamRepo}/fork`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-card border border-border-strong hover:bg-surface-raised text-foreground-secondary rounded-lg text-xs font-bold transition shrink-0"
              >
                <GitFork className="w-3.5 h-3.5" />
                <span>Fork on GitHub (1 Click)</span>
              </a>
            </div>

            {/* Step 2: Secrets Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-foreground">
                  Step 2: Add these 2 Repository Secrets to your Fork
                </p>
                <a
                  href={manualSecretsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-bold text-primary hover:text-primary-soft-foreground inline-flex items-center gap-1 underline"
                >
                  <span>Open Fork Secrets Settings</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="divide-y divide-border border border-border rounded-xl overflow-hidden bg-card">
                {secretsList.map((s) => (
                  <div key={s.name} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-foreground">{s.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{s.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(s.value, s.name)}
                      className="shrink-0 px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-foreground-secondary font-semibold text-[11px] flex items-center gap-1 transition"
                    >
                      {copiedKey === s.name ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-success" />
                          <span className="text-success font-bold">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>Copy Value</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 6. Sticky Action Footer */}
      {embedded ? (
        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-full sm:w-auto px-5 py-3 border border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition"
          >
            {syncStatus === "success" ? "Close" : "Cancel"}
          </button>
          {syncStatus === "success" && (
            <button
              type="button"
              onClick={handleCompleteSetup}
              className="w-full sm:w-auto px-6 py-3 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-2 text-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Use GitHub for daily runs</span>
            </button>
          )}
        </div>
      ) : (
      <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-full sm:w-auto px-5 py-3 border border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition flex items-center justify-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Resume Studio
        </button>

        {syncStatus !== "success" && (
          <button
            type="button"
            onClick={handleCompleteSetup}
            className="w-full sm:w-auto px-5 py-3 border border-border-strong hover:border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition flex items-center justify-center gap-1.5"
          >
            Skip Automation for Now
          </button>
        )}

        <button
          type="button"
          onClick={handleCompleteSetup}
          className="w-full sm:flex-1 py-3 bg-success hover:bg-success/90 text-success-foreground font-bold rounded-xl shadow-md shadow-success/20 transition flex items-center justify-center gap-2 text-xs"
        >
          <Sparkles className="w-4 h-4" />
          <span>{syncStatus === "success" ? "Launch Dashboard" : "Complete Setup & Launch Dashboard"}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
      )}
    </div>
  );
}

// Backward compatibility alias
export const Step4GitHub = Step5GitHub;
