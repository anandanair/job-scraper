"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AppSettings, LLMTier } from "@/types";
import { resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import { SettingsHeader } from "./SettingsHeader";
import { SettingsTabs, SettingsTabId } from "./SettingsTabs";
import { AiEngineSettings } from "./AiEngineSettings";
import { JobSearchSettings } from "./JobSearchSettings";
import { DreamJobSettings } from "./DreamJobSettings";
import { AutomationBudgetSettings } from "./AutomationBudgetSettings";
import { CloudWorkflowsSettings } from "./CloudWorkflowsSettings";
import { ExecutionLogsTab } from "./ExecutionLogsTab";
import { AppearanceSettings } from "./AppearanceSettings";
import { SettingsStickyBar } from "./SettingsStickyBar";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface SettingsClientProps {
  initialSettings: AppSettings | null;
  initialTab?: string;
}

const VALID_TABS: readonly SettingsTabId[] = [
  "ai",
  "search",
  "dream",
  "automation",
  "cloud",
  "appearance",
  "logs",
] as const;

function isValidTab(tab: string | null | undefined): tab is SettingsTabId {
  return typeof tab === "string" && (VALID_TABS as readonly string[]).includes(tab);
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
        : (typeof raw.max_jobs_per_search?.linkedin === "number"
            ? Math.min(30, raw.max_jobs_per_search.linkedin)
            : 15)
    );

    const dailyScrapeCareersFuture = Math.min(
      30,
      typeof raw.max_jobs_per_search?.daily_scrape_careers_future === "number"
        ? raw.max_jobs_per_search.daily_scrape_careers_future
        : (typeof raw.max_jobs_per_search?.careers_future === "number"
            ? Math.min(30, raw.max_jobs_per_search.careers_future)
            : 15)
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

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    if (isValidTab(tabFromUrl)) return tabFromUrl;
    if (isValidTab(initialTab)) return initialTab;
    return "ai";
  });

  const lastClickedTabRef = useRef<SettingsTabId | null>(null);

  // Keep activeTab synchronized when URL query parameter changes (e.g. navigation via Strategy Mode Pill or Back/Forward)
  useEffect(() => {
    const targetTab: SettingsTabId = isValidTab(tabFromUrl) ? tabFromUrl : "ai";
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
      if (tabId === "ai") {
        params.delete("tab");
      } else {
        params.set("tab", tabId);
      }
      const qs = params.toString();
      const newUrl = qs ? `/settings?${qs}` : "/settings";
      router.replace(newUrl, { scroll: false });
    },
    [router, searchParams]
  );

  // Save states
  const [saving, setSaving] = useState(false);

  // Live Connection Test states
  const [testingAi, setTestingAi] = useState(false);

  // Compute dirty state
  const isDirty = useMemo(() => {
    return JSON.stringify(settings) !== JSON.stringify(initialSnapshot);
  }, [settings, initialSnapshot]);

  // Generic field updater
  const handleFieldChange = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  // Apply Tier Presets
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

  // Run Test Connection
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
          `Connection verified${data.latencyMs ? ` (${data.latencyMs}ms latency)` : ""}`,
          { description: data.message },
        );
      } else {
        toast.error("Connection failed", {
          description: data.error || "Failed to connect to model.",
        });
      }
    } catch (err: any) {
      toast.error("Connection failed", {
        description: err.message || "Network error while connecting to LLM endpoint.",
      });
    } finally {
      setTestingAi(false);
    }
  };

  // Save Settings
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
          description: "Scrapers and AI workers will use these values on their next execution.",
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

  // Reset Changes
  const handleReset = async () => {
    const confirmed = await confirm({
      title: "Discard unsaved changes?",
      description:
        "All edits across your settings tabs will revert to the last saved configuration.",
      tone: "warning",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
    });
    if (confirmed) {
      setSettings(initialSnapshot);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Page Header */}
      <SettingsHeader settings={settings} />


      {/* Tab Navigation */}
      <SettingsTabs activeTab={activeTab} onChangeTab={handleTabChange} />

      {/* Tab Contents */}
      {activeTab === "ai" && (
        <AiEngineSettings
          settings={settings}
          onChange={handleFieldChange}
          onApplyTierPreset={handleApplyTierPreset}
          onTestConnection={handleTestConnection}
          isTesting={testingAi}
        />
      )}

      {activeTab === "search" && (
        <JobSearchSettings settings={settings} onChange={handleFieldChange} />
      )}

      {activeTab === "dream" && (
        <DreamJobSettings settings={settings} onChange={handleFieldChange} />
      )}

      {activeTab === "automation" && (
        <AutomationBudgetSettings settings={settings} onChange={handleFieldChange} />
      )}

      {activeTab === "cloud" && (
        <CloudWorkflowsSettings
          settings={settings}
          onChange={handleFieldChange}
          onNavigateToLogs={() => handleTabChange("logs")}
        />
      )}

      {activeTab === "appearance" && <AppearanceSettings />}

      {activeTab === "logs" && (
        <ExecutionLogsTab />
      )}

      {/* Fixed Sticky Action Bar (Appearance applies instantly; Logs has nothing to save) */}
      {activeTab !== "logs" && activeTab !== "appearance" && (
        <SettingsStickyBar
          isDirty={isDirty}
          isSaving={saving}
          onReset={handleReset}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
