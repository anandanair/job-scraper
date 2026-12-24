"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AppSettings, LLMTier, ScreeningVault } from "@/types";
import { resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import {
  SettingsSidebar,
  DEFAULT_SETTINGS_TAB,
  SettingsTabId,
  resolveSettingsTab,
} from "./SettingsSidebar";
import { AiEngineSettings } from "./AiEngineSettings";
import { ScheduleAndLimitsSettings } from "./ScheduleAndLimitsSettings";
import { ExecutionLogsTab } from "./ExecutionLogsTab";
import { AppearanceSettings } from "./AppearanceSettings";
import { DataSettings } from "./DataSettings";
import { DemoModeSettings } from "./DemoModeSettings";
import { PhoneAccessSettings } from "./PhoneAccessSettings";
import { SavedAnswersSettings } from "./SavedAnswersSettings";
import PlanScreen from "@/components/plan/PlanScreen";
import type { SearchOptionValues } from "@/components/plan/SearchOptions";
import type { PlanView } from "@/lib/plan/service";
import type { PlanUsage } from "@/lib/plan/usage";
import { UnsavedChangesBar } from "@/components/shared/UnsavedChangesBar";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface SettingsClientProps {
  initialSettings: AppSettings | null;
  initialTab?: string;
  /** What the search plan asks for, for the cost estimate. */
  planUsage: PlanUsage;
  planView: PlanView;
}

const DEFAULT_SETTINGS: AppSettings = {
  llm_provider: "gemini",
  llm_model: "gemini-3.8-flash",
  llm_api_key: "",
  llm_base_url: null,
  llm_tier: "free",
  linkedin_search_queries: ["Software Engineer", "Full Stack Developer"],
  linkedin_location: "Singapore",
  linkedin_geo_id: "102454443",
  linkedin_job_type: "F",
  linkedin_job_posting_date: "r86400",
  linkedin_f_wt: "1,2,3",
  linkedin_relevance_strictness: "balanced",
  linkedin_sort_by: "relevance",
  careers_future_search_queries: ["Software Engineer", "Frontend Developer"],
  careers_future_search_categories: ["Information Technology"],
  careers_future_search_employment_types: ["Full Time"],
  scraping_sources: ["linkedin"],
  jobs_to_score_per_run: 2,
  jobs_to_customize_per_run: 1,
  max_jobs_per_search: {
    linkedin: 5,
    careers_future: 5,
    daily_scrape_linkedin: 15,
    daily_scrape_careers_future: 15,
  },
  llm_max_rpm: 5,
  llm_request_delay_seconds: 15,
  llm_daily_request_budget: 0,
};

export default function SettingsClient({
  initialSettings,
  initialTab,
  planUsage,
  planView,
}: SettingsClientProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const tabFromUrl = searchParams.get("tab");

  const mergedSettings = useMemo<AppSettings>(() => {
    const raw = {
      ...DEFAULT_SETTINGS,
      ...(initialSettings || {}),
    };

    const dailyJobs =
      typeof raw.max_jobs_per_search?.daily_jobs === "number"
        ? raw.max_jobs_per_search.daily_jobs
        : Math.max(1, (raw.jobs_to_score_per_run || 2) * 6);

    const dailyResumes =
      typeof raw.max_jobs_per_search?.daily_resumes === "number"
        ? raw.max_jobs_per_search.daily_resumes
        : Math.max(1, (raw.jobs_to_customize_per_run || 1) * 6);

    const dailyScrapeLinkedin = Math.min(
      30,
      typeof raw.max_jobs_per_search?.daily_scrape_linkedin === "number"
        ? raw.max_jobs_per_search.daily_scrape_linkedin
        : typeof raw.max_jobs_per_search?.linkedin === "number"
        ? Math.min(30, raw.max_jobs_per_search.linkedin)
        : 15
    );

    const dailyScrapeCareersFuture = Math.min(
      30,
      typeof raw.max_jobs_per_search?.daily_scrape_careers_future === "number"
        ? raw.max_jobs_per_search.daily_scrape_careers_future
        : typeof raw.max_jobs_per_search?.careers_future === "number"
        ? Math.min(30, raw.max_jobs_per_search.careers_future)
        : 15
    );

    return {
      ...raw,
      linkedin_relevance_strictness: raw.linkedin_relevance_strictness || "balanced",
      linkedin_sort_by: raw.linkedin_sort_by || "relevance",
      max_jobs_per_search: {
        ...(raw.max_jobs_per_search || {}),
        daily_scrape_linkedin: dailyScrapeLinkedin,
        daily_scrape_careers_future: dailyScrapeCareersFuture,
        daily_jobs: dailyJobs,
        daily_resumes: dailyResumes,
      },
    };
  }, [initialSettings]);

  const [initialSnapshot, setInitialSnapshot] = useState<AppSettings>(mergedSettings);
  const [settings, setSettings] = useState<AppSettings>(mergedSettings);

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() =>
    resolveSettingsTab(tabFromUrl || initialTab)
  );

  const lastClickedTabRef = useRef<SettingsTabId | null>(null);

  useEffect(() => {
    const targetTab = resolveSettingsTab(tabFromUrl);
    if (lastClickedTabRef.current === targetTab) {
      lastClickedTabRef.current = null;
    }
    setActiveTab(targetTab);
  }, [tabFromUrl]);

  const handleTabChange = useCallback(
    (tabId: SettingsTabId) => {
      lastClickedTabRef.current = tabId;
      setActiveTab(tabId);
      const params = new URLSearchParams(searchParams ? searchParams.toString() : "");
      if (tabId === DEFAULT_SETTINGS_TAB) {
        params.delete("tab");
      } else {
        params.set("tab", tabId);
      }
      const qs = params.toString();
      router.replace(qs ? `/settings?${qs}` : "/settings", { scroll: false });
    },
    [router, searchParams]
  );

  const [saving, setSaving] = useState(false);
  const [testingAi, setTestingAi] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(initialSnapshot),
    [settings, initialSnapshot]
  );

  const handleFieldChange = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleApplyTierPreset = (tier: LLMTier) => {
    setSettings((prev) => {
      const modelEntry = resolveModelCatalogEntry(prev.llm_provider, prev.llm_model);
      if (tier === "free" && modelEntry.supportsFreeTier) {
        return {
          ...prev,
          llm_tier: "free",
          llm_max_rpm: modelEntry.recommendedFreeRpm,
          llm_request_delay_seconds: modelEntry.recommendedFreeDelaySeconds,
        };
      }
      return {
        ...prev,
        llm_tier: "paid",
        llm_max_rpm: 60,
        llm_request_delay_seconds: modelEntry.recommendedPaidDelaySeconds || 1,
      };
    });
  };

  const handleTestConnection = async () => {
    setTestingAi(true);
    try {
      const res = await fetch("/api/settings/test-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: settings.llm_provider,
          model: settings.llm_model,
          apiKey: settings.llm_api_key,
          baseUrl: settings.llm_base_url,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(
          `Connection verified${data.latencyMs ? ` (${data.latencyMs}ms)` : ""}`,
          { description: data.message }
        );
      } else {
        toast.error("Connection failed", {
          description: data.error || "Could not connect to model.",
        });
      }
    } catch (err: any) {
      toast.error("Connection failed", {
        description: err.message || "Network error while testing connection.",
      });
    } finally {
      setTestingAi(false);
    }
  };

  // Saved answers save on their own (not through the unsaved-changes bar). Keep both copies
  // in step so a later settings save doesn't write back an old vault.
  const handleSaveVault = async (vault: ScreeningVault) => {
    const res = await fetch("/api/home/habit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_vault", screeningVault: vault }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "Couldn't save your answers");
    const saved = data.screeningVault as ScreeningVault;
    setSettings((prev) => ({ ...prev, screening_vault: saved }));
    setInitialSnapshot((prev) => ({ ...prev, screening_vault: saved }));
  };

  // The plan tab's search options save on their own too.
  const handleSearchOptionsSaved = (changes: Partial<SearchOptionValues>) => {
    setSettings((prev) => ({ ...prev, ...changes }));
    setInitialSnapshot((prev) => ({ ...prev, ...changes }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const saved = data.settings || settings;
        setSettings(saved);
        setInitialSnapshot(saved);
        toast.success("Settings saved", {
          description: "Your updated preferences will be used on the next run.",
        });
      } else {
        toast.error(data.error || "Failed to save settings.");
      }
    } catch (err: any) {
      toast.error(err.message || "Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const confirmed = await confirm({
      title: "Discard unsaved changes?",
      description: "Your edits will revert to the last saved settings.",
      tone: "warning",
      confirmLabel: "Discard",
      cancelLabel: "Keep editing",
    });
    if (confirmed) {
      setSettings(initialSnapshot);
    }
  };

  return (
    <div className="flex flex-col md:h-full md:min-h-0">
      {/* Minimal Page Header */}
      <header className="mb-4 shrink-0 border-b border-border/70 pb-3.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your search plan, saved answers, AI model, schedule and data.
        </p>
      </header>

      {/* 2-Column Layout: Stationary Sidebar + Scrollable Content */}
      <div className="flex flex-col gap-5 md:min-h-0 md:flex-1 md:flex-row md:gap-8">
        <SettingsSidebar activeTab={activeTab} onChangeTab={handleTabChange} />

        <div
          className={
            activeTab === "logs"
              ? "min-w-0 flex-1 md:flex md:min-h-0 md:flex-col"
              : `min-w-0 flex-1 md:h-full md:overflow-y-auto md:pr-1 ${
                  isDirty || saving ? "pb-20" : "pb-4"
                }`
          }
        >
          {/* Stays mounted, so unsaved plan edits survive a look at another tab. */}
          <div hidden={activeTab !== "plan"}>
            <PlanScreen
              embedded
              initialView={planView}
              searchOptions={{
                linkedin_relevance_strictness: mergedSettings.linkedin_relevance_strictness || "balanced",
                linkedin_sort_by: mergedSettings.linkedin_sort_by || "relevance",
              }}
              onSearchOptionsSaved={handleSearchOptionsSaved}
            />
          </div>

          {activeTab === "answers" && (
            <SavedAnswersSettings
              vault={settings.screening_vault || {}}
              onSaveVault={handleSaveVault}
            />
          )}

          {activeTab === "ai" && (
            <AiEngineSettings
              settings={settings}
              onChange={handleFieldChange}
              onApplyTierPreset={handleApplyTierPreset}
              onTestConnection={handleTestConnection}
              isTesting={testingAi}
            />
          )}

          {activeTab === "schedule" && (
            <ScheduleAndLimitsSettings
              settings={settings}
              planUsage={planUsage}
              onChange={handleFieldChange}
              onNavigateToLogs={() => handleTabChange("logs")}
            />
          )}

          {activeTab === "logs" && <ExecutionLogsTab />}

          {activeTab === "data" && <DataSettings />}

          {activeTab === "phone" && <PhoneAccessSettings />}

          {activeTab === "appearance" && <AppearanceSettings />}

          {activeTab === "demo" && <DemoModeSettings />}
        </div>
      </div>

      {/* Conditional Floating Save Bar */}
      {activeTab !== "plan" && activeTab !== "logs" && activeTab !== "appearance" && activeTab !== "data" && activeTab !== "phone" && activeTab !== "demo" && (
        <UnsavedChangesBar
          isDirty={isDirty}
          isSaving={saving}
          onReset={handleReset}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
