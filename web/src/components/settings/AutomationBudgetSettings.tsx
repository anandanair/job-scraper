"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  Calculator,
  ShieldCheck,
  AlertTriangle,
  Globe,
  Lock,
  ArrowRight,
  CheckCircle2,
  Info,
  Sparkles,
  FileText,
  Building,
} from "lucide-react";
import { AppSettings } from "@/types";
import {
  ModelDefinition,
  calculateMonthlyCost,
  estimateScrapeTriageUsage,
  resolveModelCatalogEntry,
} from "@/lib/setup/modelCatalog";

interface AutomationBudgetSettingsProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

const HARD_SAFETY_SCRAPE_MAX = 30;

export function AutomationBudgetSettings({
  settings,
  onChange,
}: AutomationBudgetSettingsProps) {
  // Current active curated or custom model definition
  const activeModel = useMemo<ModelDefinition>(() => {
    return resolveModelCatalogEntry(settings.llm_provider, settings.llm_model);
  }, [settings.llm_provider, settings.llm_model]);

  const isFreeTier =
    settings.llm_tier === "free" && activeModel.supportsFreeTier;

  // Active sources & search queries
  const isLinkedinActive = settings.scraping_sources?.includes("linkedin") ?? true;
  const isCfActive = settings.scraping_sources?.includes("careers_future") ?? false;
  const isRemoteOkActive = settings.scraping_sources?.includes("remote_ok") ?? false;
  const isAtsActive = settings.scraping_sources?.includes("ats") ?? false;

  const linkedinQueries = Array.isArray(settings.linkedin_search_queries)
    ? settings.linkedin_search_queries
    : [];
  const cfQueries =
    Array.isArray(settings.careers_future_search_queries) &&
    settings.careers_future_search_queries.length > 0
      ? settings.careers_future_search_queries
      : linkedinQueries;

  // Exact daily volume: persisted in max_jobs_per_search
  const getInitialDailyJobs = () => {
    if (typeof settings.max_jobs_per_search?.daily_jobs === "number") {
      return settings.max_jobs_per_search.daily_jobs;
    }
    return Math.max(1, (settings.jobs_to_score_per_run || 2) * 6);
  };

  const getInitialDailyResumes = () => {
    if (typeof settings.max_jobs_per_search?.daily_resumes === "number") {
      return settings.max_jobs_per_search.daily_resumes;
    }
    return Math.max(1, (settings.jobs_to_customize_per_run || 1) * 6);
  };

  const getInitialScrapeLinkedin = () => {
    if (typeof settings.max_jobs_per_search?.daily_scrape_linkedin === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.daily_scrape_linkedin)
      );
    }
    if (typeof settings.max_jobs_per_search?.linkedin === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.linkedin)
      );
    }
    return 15;
  };

  const getInitialScrapeCf = () => {
    if (typeof settings.max_jobs_per_search?.daily_scrape_careers_future === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.daily_scrape_careers_future)
      );
    }
    if (typeof settings.max_jobs_per_search?.careers_future === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.careers_future)
      );
    }
    return 15;
  };

  const getInitialScrapeRemoteOk = () => {
    if (typeof settings.max_jobs_per_search?.daily_scrape_remote_ok === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.daily_scrape_remote_ok)
      );
    }
    return 10;
  };

  const getInitialScrapeAts = () => {
    if (typeof settings.max_jobs_per_search?.daily_scrape_ats === "number") {
      return Math.min(
        HARD_SAFETY_SCRAPE_MAX,
        Math.max(5, settings.max_jobs_per_search.daily_scrape_ats)
      );
    }
    return 10;
  };

  const [dailyJobs, setDailyJobs] = useState<number>(getInitialDailyJobs);
  const [dailyResumes, setDailyResumes] = useState<number>(getInitialDailyResumes);
  const [dailyScrapeLinkedin, setDailyScrapeLinkedin] = useState<number>(getInitialScrapeLinkedin);
  const [dailyScrapeCf, setDailyScrapeCf] = useState<number>(getInitialScrapeCf);
  const [dailyScrapeRemoteOk, setDailyScrapeRemoteOk] = useState<number>(getInitialScrapeRemoteOk);
  const [dailyScrapeAts, setDailyScrapeAts] = useState<number>(getInitialScrapeAts);

  // Keep state in sync if settings reloads from server or resets
  useEffect(() => {
    setDailyJobs(getInitialDailyJobs());
    setDailyResumes(getInitialDailyResumes());
    setDailyScrapeLinkedin(getInitialScrapeLinkedin());
    setDailyScrapeCf(getInitialScrapeCf());
    setDailyScrapeRemoteOk(getInitialScrapeRemoteOk());
    setDailyScrapeAts(getInitialScrapeAts());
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
      linkedinQueryCount: linkedinQueries.length,
      careersFutureActive: isCfActive,
      careersFutureDailyScrape: dailyScrapeCf,
      careersFutureQueryCount: cfQueries.length,
    }),
    [
      isLinkedinActive,
      dailyScrapeLinkedin,
      linkedinQueries.length,
      isCfActive,
      dailyScrapeCf,
      cfQueries.length,
    ]
  );

  const triageUsage = useMemo(
    () => estimateScrapeTriageUsage(triageConfig),
    [triageConfig]
  );

  // Calculate live budget & quota metrics (including Stage 1 scrape LLM triage & search mode weight)
  const costCalc = useMemo(() => {
    return calculateMonthlyCost(
      activeModel,
      settings.llm_tier,
      dailyJobs,
      dailyResumes,
      {
        searchMode: settings.job_search_mode,
        triage: triageConfig,
      }
    );
  }, [
    activeModel,
    settings.llm_tier,
    settings.job_search_mode,
    dailyJobs,
    dailyResumes,
    triageConfig,
  ]);

  // Total daily scraped postings across all active platforms
  const totalDailyScraped =
    (isLinkedinActive ? dailyScrapeLinkedin : 0) +
    (isCfActive ? dailyScrapeCf : 0) +
    (isRemoteOkActive ? dailyScrapeRemoteOk : 0) +
    (isAtsActive ? dailyScrapeAts : 0);

  // Handle changing LinkedIn scraping slider
  const handleDailyScrapeLinkedinChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeLinkedin(clamped);
    const queryCount = Math.max(1, linkedinQueries.length);
    const perQuery = Math.max(1, Math.floor(clamped / queryCount));

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: clamped,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      linkedin: perQuery,
      daily_jobs: dailyJobs,
      daily_resumes: dailyResumes,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);
  };

  // Handle changing CareersFuture scraping slider
  const handleDailyScrapeCfChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeCf(clamped);
    const queryCount = Math.max(1, cfQueries.length);
    const perQuery = Math.max(1, Math.floor(clamped / queryCount));

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: clamped,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      careers_future: perQuery,
      daily_jobs: dailyJobs,
      daily_resumes: dailyResumes,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);
  };

  // Handle changing RemoteOK scraping slider
  const handleDailyScrapeRemoteOkChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeRemoteOk(clamped);

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: clamped,
      daily_scrape_ats: dailyScrapeAts,
      daily_jobs: dailyJobs,
      daily_resumes: dailyResumes,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);
  };

  // Handle changing Direct ATS scraping slider
  const handleDailyScrapeAtsChange = (val: number) => {
    const clamped = Math.min(HARD_SAFETY_SCRAPE_MAX, Math.max(5, val));
    setDailyScrapeAts(clamped);

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: clamped,
      daily_jobs: dailyJobs,
      daily_resumes: dailyResumes,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);
  };

  // Handle changing daily jobs slider -> auto-sets batch limit, daily_jobs, and safe delay
  const handleDailyJobsChange = (val: number) => {
    setDailyJobs(val);
    const perRun = Math.max(1, Math.ceil(val / 6));
    onChange("jobs_to_score_per_run", perRun);

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      daily_jobs: val,
      daily_resumes: dailyResumes,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);

    // Predefined safe guardrails matching setup
    const safeDelay = isFreeTier ? activeModel.recommendedFreeDelaySeconds : 1;
    const safeRpm = isFreeTier ? activeModel.recommendedFreeRpm : 60;
    onChange("llm_request_delay_seconds", safeDelay);
    onChange("llm_max_rpm", safeRpm);
  };

  // Handle changing daily resumes slider -> auto-sets batch limit, daily_resumes, and safe delay
  const handleDailyResumesChange = (val: number) => {
    setDailyResumes(val);
    const perRun = Math.max(1, Math.ceil(val / 6));
    onChange("jobs_to_customize_per_run", perRun);

    const updatedMaxJobs = {
      ...(settings.max_jobs_per_search || {}),
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      daily_jobs: dailyJobs,
      daily_resumes: val,
    };
    onChange("max_jobs_per_search", updatedMaxJobs);

    // Predefined safe guardrails matching setup
    const safeDelay = isFreeTier ? activeModel.recommendedFreeDelaySeconds : 1;
    const safeRpm = isFreeTier ? activeModel.recommendedFreeRpm : 60;
    onChange("llm_request_delay_seconds", safeDelay);
    onChange("llm_max_rpm", safeRpm);
  };

  return (
    <div className="space-y-6">
      {/* 1. Autonomous Pipeline Funnel Visualizer */}
      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h3 className="text-xs font-bold text-foreground-secondary uppercase tracking-wider">
              Autonomous Daily Pipeline Flow
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Visualizing the full journey from daily job scraping to AI scoring and resume tailoring.
            </p>
          </div>
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full border self-start sm:self-auto ${
              totalDailyScraped <= dailyJobs
                ? "bg-success-soft text-success-soft-foreground border-success-border"
                : "bg-blue-soft text-blue-soft-foreground border-blue-border"
            }`}
          >
            {totalDailyScraped <= dailyJobs ? "Balanced Pipeline" : "Funnel Filtering Active"}
          </span>
        </div>

        {/* 3-Step Flow Diagram */}
        <div className="grid grid-cols-1 md:grid-cols-5 items-center gap-3 pt-1">
          {/* Step 1: Scrape */}
          <div className="md:col-span-1 p-3.5 rounded-xl bg-muted border border-border/80 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-muted-foreground text-xs font-bold uppercase tracking-wider">
              <Globe className="w-3.5 h-3.5 text-blue" />
              <span>1. Scrape</span>
            </div>
            <div className="text-lg font-black text-foreground font-mono">
              ~{totalDailyScraped}
            </div>
            <p className="text-[10px] text-muted-foreground">jobs / day collected</p>
          </div>

          {/* Arrow 1 */}
          <div className="hidden md:flex justify-center text-subtle-foreground">
            <ArrowRight className="w-5 h-5 text-primary" />
          </div>

          {/* Step 2: Score */}
          <div className="md:col-span-1 p-3.5 rounded-xl bg-primary-soft/70 border border-primary-border/80 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-primary-soft-foreground text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>2. AI Score</span>
            </div>
            <div className="text-lg font-black text-primary-soft-foreground font-mono">
              {dailyJobs}
            </div>
            <p className="text-[10px] text-primary/80">jobs / day evaluated</p>
          </div>

          {/* Arrow 2 */}
          <div className="hidden md:flex justify-center text-subtle-foreground">
            <ArrowRight className="w-5 h-5 text-primary" />
          </div>

          {/* Step 3: Tailor */}
          <div className="md:col-span-1 p-3.5 rounded-xl bg-success-soft/70 border border-success-border/80 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-success-soft-foreground text-xs font-bold uppercase tracking-wider">
              <FileText className="w-3.5 h-3.5 text-success" />
              <span>3. Tailor</span>
            </div>
            <div className="text-lg font-black text-success-soft-foreground font-mono">
              {dailyResumes}
            </div>
            <p className="text-[10px] text-success-soft-foreground/80">resumes / day tailored</p>
          </div>
        </div>

        {/* Informative Pipeline Note */}
        <div className="p-3 rounded-xl bg-muted border border-border text-xs text-muted-foreground flex items-start gap-2.5">
          <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          {totalDailyScraped <= dailyJobs ? (
            <span>
              <strong>Zero Backlog Guarantee:</strong> Your scraping volume (~{totalDailyScraped} jobs/day) fits within your daily scoring capacity ({dailyJobs} jobs/day). All freshly scraped postings will be evaluated on the same day without accumulating an un-evaluated queue.
            </span>
          ) : (
            <span>
              <strong>Newest-First Prioritization:</strong> Scraping collects ~{totalDailyScraped} jobs/day, while AI scoring evaluates the top <strong>{dailyJobs} newest postings first</strong> each day. Adjust your scraping sliders below if you want exact 1:1 parity and zero surplus.
            </span>
          )}
        </div>
      </div>

      {/* 2. Daily Scraping Volume Calibration (Stage 1) */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-border gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-bold text-foreground-secondary uppercase tracking-wider">
                Daily Job Scraping Volume (Stage 1)
              </h3>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Control the maximum number of new listings scraped daily across your selected job boards.
            </p>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground bg-surface-raised px-2.5 py-1 rounded-lg border border-border self-start sm:self-auto">
            <Lock className="w-3.5 h-3.5 text-primary" />
            <span>Max Cap: {HARD_SAFETY_SCRAPE_MAX} jobs/source</span>
          </div>
        </div>

        {/* Sliders Grid for Scraping Sources */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* LinkedIn Scraping Slider */}
          {isLinkedinActive && (
            <div className="bg-muted/70 p-4 rounded-xl border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded bg-success text-success-foreground flex items-center justify-center font-bold text-[10px]">
                    in
                  </div>
                  <span>LinkedIn Jobs / Day</span>
                </div>
                <span className="font-mono bg-card text-success-soft-foreground px-2 py-0.5 rounded border border-success-border font-bold shadow-2xs">
                  {dailyScrapeLinkedin} jobs/day
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={HARD_SAFETY_SCRAPE_MAX}
                step={1}
                value={dailyScrapeLinkedin}
                onChange={(e) => handleDailyScrapeLinkedinChange(Number(e.target.value))}
                className="w-full accent-success cursor-pointer h-1.5 bg-border rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
                <span>5 jobs</span>
                <span>15 (Recommended)</span>
                <span>30 (Safety Max)</span>
              </div>
              <p className="text-[11px] text-muted-foreground pt-0.5">
                Spreads across <strong>{linkedinQueries.length} target titles</strong> (~{Math.max(1, Math.floor(dailyScrapeLinkedin / Math.max(1, linkedinQueries.length)))} jobs per title) · <span className="font-semibold text-primary-soft-foreground">~{triageUsage.linkedinCalls} AI triage calls/day</span>.
              </p>
            </div>
          )}

          {/* CareersFuture Scraping Slider */}
          {isCfActive && (
            <div className="bg-muted/70 p-4 rounded-xl border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded bg-danger text-danger-foreground flex items-center justify-center font-bold text-[10px]">
                    SG
                  </div>
                  <span>MyCareersFuture / Day</span>
                </div>
                <span className="font-mono bg-card text-danger-soft-foreground px-2 py-0.5 rounded border border-danger-border font-bold shadow-2xs">
                  {dailyScrapeCf} jobs/day
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={HARD_SAFETY_SCRAPE_MAX}
                step={1}
                value={dailyScrapeCf}
                onChange={(e) => handleDailyScrapeCfChange(Number(e.target.value))}
                className="w-full accent-danger cursor-pointer h-1.5 bg-border rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
                <span>5 jobs</span>
                <span>15 (Recommended)</span>
                <span>30 (Safety Max)</span>
              </div>
              <p className="text-[11px] text-muted-foreground pt-0.5">
                Spreads across <strong>{cfQueries.length} target titles</strong> (~{Math.max(1, Math.floor(dailyScrapeCf / Math.max(1, cfQueries.length)))} jobs per title) · <span className="font-semibold text-primary-soft-foreground">~{triageUsage.careersFutureCalls} AI triage calls/day</span>.
              </p>
            </div>
          )}

          {/* RemoteOK Scraping Slider */}
          {isRemoteOkActive && (
            <div className="bg-muted/70 p-4 rounded-xl border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded bg-info text-info-foreground flex items-center justify-center font-bold text-[10px]">
                    <Globe className="w-3 h-3" />
                  </div>
                  <span>RemoteOK Jobs / Day</span>
                </div>
                <span className="font-mono bg-card text-info-soft-foreground px-2 py-0.5 rounded border border-info-border font-bold shadow-2xs">
                  {dailyScrapeRemoteOk} jobs/day
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={HARD_SAFETY_SCRAPE_MAX}
                step={1}
                value={dailyScrapeRemoteOk}
                onChange={(e) => handleDailyScrapeRemoteOkChange(Number(e.target.value))}
                className="w-full accent-info cursor-pointer h-1.5 bg-border rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
                <span>5 jobs</span>
                <span>10 (Recommended)</span>
                <span>30 (Safety Max)</span>
              </div>
              <p className="text-[11px] text-muted-foreground pt-0.5">
                Ranks & extracts top worldwide remote postings matching your role concepts & tech stack · <span className="font-semibold text-success-soft-foreground">0 AI triage calls</span>.
              </p>
            </div>
          )}

          {/* Direct ATS Scraping Slider */}
          {isAtsActive && (
            <div className="bg-muted/70 p-4 rounded-xl border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded bg-purple text-purple-foreground flex items-center justify-center font-bold text-[10px]">
                    <Building className="w-3 h-3" />
                  </div>
                  <span>Direct ATS Jobs / Day</span>
                </div>
                <span className="font-mono bg-card text-purple-soft-foreground px-2 py-0.5 rounded border border-purple-border font-bold shadow-2xs">
                  {dailyScrapeAts} jobs/day
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={HARD_SAFETY_SCRAPE_MAX}
                step={1}
                value={dailyScrapeAts}
                onChange={(e) => handleDailyScrapeAtsChange(Number(e.target.value))}
                className="w-full accent-purple cursor-pointer h-1.5 bg-border rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
                <span>5 jobs</span>
                <span>10 (Recommended)</span>
                <span>30 (Safety Max)</span>
              </div>
              <p className="text-[11px] text-muted-foreground pt-0.5">
                Pulls directly from target company boards (Greenhouse, Lever, Ashby) · <span className="font-semibold text-success-soft-foreground">0 AI triage calls</span>.
              </p>
            </div>
          )}
        </div>

        {/* Safety Callout */}
        <div className="p-3 rounded-xl bg-warning-soft/60 border border-warning-border text-warning-soft-foreground text-xs flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-warning-soft-foreground shrink-0" />
          <span>
            <strong>Anti-Ban Safety Limit:</strong> Scraping is strictly restricted to a maximum of 30 jobs/day per platform. This prevents LinkedIn from rate-limiting your guest requests or flagging your network IP.
          </span>
        </div>
      </div>

      {/* 3. Interactive Budget & Daily Volume Sliders (Stages 2 & 3) */}
      <div className="bg-gradient-to-br from-primary-soft/70 via-card to-muted rounded-2xl border border-primary-border p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-primary-border/70 gap-2">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-primary text-primary-foreground rounded-xl shadow-xs">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
                Monthly AI Budget & Daily Quota Simulator
              </h3>
              <p className="text-xs text-muted-foreground">
                Live simulation for <span className="font-semibold text-foreground-secondary">{activeModel.name}</span> (
                <span className={costCalc.isCustomPricing ? "text-foreground-secondary font-bold" : isFreeTier ? "text-success-soft-foreground font-bold" : "text-primary-soft-foreground font-bold"}>
                  {costCalc.isCustomPricing ? "Custom Model" : isFreeTier ? "Free Tier" : "Paid Tier"}
                </span>)
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-xs text-muted-foreground block">Estimated Cost</span>
            <span className="text-base sm:text-lg font-extrabold text-primary-soft-foreground font-mono">
              {costCalc.formattedCost}
            </span>
          </div>
        </div>

        {/* Sliders Grid: Jobs / Day (Stage 2) and Resumes / Day (Stage 3) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Slider 1: Jobs Scored / Day */}
          <div className="bg-card p-4 rounded-xl border border-border/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
              <span>Jobs Scored / Day (Stage 2)</span>
              <span className="font-mono bg-primary-soft text-primary-soft-foreground px-2 py-0.5 rounded border border-primary-border font-bold">
                {dailyJobs} jobs/day
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={60}
              step={1}
              value={dailyJobs}
              onChange={(e) => handleDailyJobsChange(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
            />
            <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
              <span>1 job</span>
              <span>12 (Default)</span>
              <span>60 jobs/day</span>
            </div>
            <p className="text-[11px] text-muted-foreground pt-1">
              Auto-calibrates to <strong>{settings.jobs_to_score_per_run} jobs per run</strong> across 6 daily cycles.
            </p>
          </div>

          {/* Slider 2: Resumes Tailored / Day */}
          <div className="bg-card p-4 rounded-xl border border-border/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-foreground-secondary">
              <span>Resumes Tailored / Day (Stage 3)</span>
              <span className="font-mono bg-primary-soft text-primary-soft-foreground px-2 py-0.5 rounded border border-primary-border font-bold">
                {dailyResumes} resumes/day
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={12}
              step={1}
              value={dailyResumes}
              onChange={(e) => handleDailyResumesChange(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
            />
            <div className="flex justify-between text-[10px] text-subtle-foreground font-mono">
              <span>1 resume</span>
              <span>2 (Default)</span>
              <span>12 resumes/day</span>
            </div>
            <p className="text-[11px] text-muted-foreground pt-1">
              Each resume consumes 3 LLM calls. Auto-calibrates to <strong>{settings.jobs_to_customize_per_run} per run</strong>.
            </p>
          </div>
        </div>

        {/* Quota Usage Gauge & Alerts */}
        <div className="bg-card p-4 rounded-xl border border-border/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-foreground-secondary">Estimated Daily Request Usage</span>
            <span className="font-mono font-bold text-foreground">
              ~{costCalc.dailyCalls} / {costCalc.rpdCap ? `${costCalc.rpdCap} RPD` : "Unlimited (Paid)"}
            </span>
          </div>

          <div className="text-[11px] text-muted-foreground font-mono bg-muted px-3 py-2 rounded-lg border border-border flex flex-wrap items-center justify-between gap-2">
            <span>
              ~{costCalc.triageCalls} scrape triage (LinkedIn/CF) + {costCalc.scoringCalls} scoring (1/job) + {costCalc.tailoringCalls} tailoring (3/res)
            </span>
            <span className="font-bold text-foreground-secondary">= ~{costCalc.dailyCalls} calls/day</span>
          </div>

          {/* Progress Bar */}
          {costCalc.rpdCap && (
            <div className="w-full bg-surface-raised rounded-full h-2 overflow-hidden border border-border">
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

          {/* Alert Callouts */}
          {costCalc.isOverRpdQuota ? (
            <div className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger-soft-foreground text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0" />
              <span>
                <strong>Quota Warning:</strong> Estimated daily workload (~{costCalc.dailyCalls} calls) exceeds the free tier cap ({costCalc.rpdCap} RPD) for {activeModel.name}. Lower your daily volume or switch to a paid API key.
              </span>
            </div>
          ) : costCalc.isBufferLow ? (
            <div className="p-3 rounded-lg bg-warning-soft border border-warning-border text-warning-soft-foreground text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
              <span>
                <strong>Buffer Alert:</strong> Only ~{costCalc.bufferRemaining} calls remaining before reaching the daily free quota.
              </span>
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-muted-foreground pt-1">
            <span>
              Monthly Token Estimate ({settings.job_search_mode === "dream_hunter" ? "Dream Hunter" : "Get Hired Fast"}):
            </span>
            <span className="font-mono text-foreground-secondary font-semibold">
              ~{(costCalc.totalTokens / 1_000_000).toFixed(2)}M Tokens / mo{" "}
              <span className="text-subtle-foreground font-normal">
                (In {(costCalc.monthlyInputTokens / 1_000_000).toFixed(2)}M · Out {(costCalc.monthlyOutputTokens / 1_000_000).toFixed(2)}M)
              </span>
            </span>
          </div>
          <p className="text-[11px] text-subtle-foreground leading-snug">
            Includes automated Stage 1 scrape triage, Stage 2 scoring, and Stage 3 tailoring. Manual on-demand tools (Cover Letter, Outreach, Interview Prep, Deep Dossier) only consume calls when triggered.
          </p>
        </div>
      </div>

      {/* 4. Automated Safe Configuration Summary */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-success" />
          <h4 className="text-xs font-bold text-foreground-secondary uppercase tracking-wider">
            Automated Rate-Limit Guardrails (Pre-defined for Safety)
          </h4>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Scraping, scoring, and tailoring batch limits are automatically derived to protect against rate limits and ensure smooth execution:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3 rounded-xl bg-muted border border-border">
            <span className="text-[10px] uppercase font-bold text-subtle-foreground block">Scraping Target</span>
            <span className="text-xs font-bold text-foreground-secondary font-mono mt-0.5 block">
              ~{totalDailyScraped} jobs / day
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted border border-border">
            <span className="text-[10px] uppercase font-bold text-subtle-foreground block">Scoring Batch</span>
            <span className="text-xs font-bold text-foreground-secondary font-mono mt-0.5 block">
              {settings.jobs_to_score_per_run} jobs / run (6x daily)
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted border border-border">
            <span className="text-[10px] uppercase font-bold text-subtle-foreground block">Tailoring Batch</span>
            <span className="text-xs font-bold text-foreground-secondary font-mono mt-0.5 block">
              {settings.jobs_to_customize_per_run} resumes / run (6x daily)
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted border border-border">
            <span className="text-[10px] uppercase font-bold text-subtle-foreground block">Safety Request Delay</span>
            <span className="text-xs font-bold text-foreground-secondary font-mono mt-0.5 block">
              {settings.llm_request_delay_seconds}s between requests
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}