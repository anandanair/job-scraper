"use client";

import React from "react";
import { Bot, MapPin, Sliders } from "lucide-react";
import { AppSettings } from "@/types";
import { PROVIDER_DEFINITIONS, isKnownProvider } from "@/lib/setup/modelCatalog";

interface SettingsHeaderProps {
  settings: AppSettings;
}

export function SettingsHeader({ settings }: SettingsHeaderProps) {
  const providerLabel = isKnownProvider(settings.llm_provider)
    ? PROVIDER_DEFINITIONS[settings.llm_provider].name
    : `Unsupported (${settings.llm_provider || "none"})`;

  const dailyJobs =
    typeof settings.max_jobs_per_search?.daily_jobs === "number"
      ? settings.max_jobs_per_search.daily_jobs
      : (settings.jobs_to_score_per_run || 2) * 6;

  const dailyResumes =
    typeof settings.max_jobs_per_search?.daily_resumes === "number"
      ? settings.max_jobs_per_search.daily_resumes
      : (settings.jobs_to_customize_per_run || 1) * 6;

  return (
    <div className="mb-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Settings & Configuration
          </h1>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-soft text-primary-soft-foreground border border-primary-border">
            Live
          </span>
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl">
          Manage your AI model selection, job search criteria, daily workloads, and cloud automation.
          All settings persist directly to your Supabase database.
        </p>
      </div>

      {/* Quick Summary Badges */}
      <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-border">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-muted border border-border text-xs text-foreground-secondary">
          <Bot className="w-3.5 h-3.5 text-primary" />
          <span className="font-semibold">{providerLabel}:</span>
          <span className="font-mono text-muted-foreground">{settings.llm_model}</span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
              settings.llm_tier === "free"
                ? "bg-success/12 text-success-soft-foreground"
                : "bg-primary/12 text-primary-soft-foreground"
            }`}
          >
            {settings.llm_tier === "free" ? "Free Tier" : "Paid Tier"}
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-muted border border-border text-xs text-foreground-secondary">
          <MapPin className="w-3.5 h-3.5 text-blue" />
          <span className="font-semibold">Target:</span>
          <span className="text-muted-foreground">{settings.linkedin_location || "Singapore"}</span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-muted border border-border text-xs text-foreground-secondary">
          <Sliders className="w-3.5 h-3.5 text-warning" />
          <span className="font-semibold">Workload:</span>
          <span className="text-muted-foreground">
            {dailyJobs} jobs / {dailyResumes} resumes daily ({settings.jobs_to_score_per_run} score / {settings.jobs_to_customize_per_run} tailor / run)
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-muted border border-border text-xs text-foreground-secondary">
          <span className="font-semibold">Schedule:</span>
          <span className="text-muted-foreground">
            {settings.automation_mode === "local"
              ? "Local Background Task"
              : settings.automation_mode === "github"
              ? "GitHub Actions (Cloud)"
              : settings.automation_mode === "manual"
              ? "Manual Only"
              : "Default"}
          </span>
        </div>
      </div>
    </div>
  );
}
