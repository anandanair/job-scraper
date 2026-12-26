"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { DemoLock } from "@/components/demo/DemoLock";
import { legacyPerRunBatch, resolveDailyLimits } from "@/lib/daily-limits";
import type { PlanUsage } from "@/lib/plan/usage";
import { resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import { sorterInUse } from "@/lib/sorter/choice";
import type { AppSettings } from "@/types";
import AppUpdatesCard from "./finding/AppUpdatesCard";
import CostCard from "./finding/CostCard";
import DailyNumbers from "./finding/DailyNumbers";
import { NO_REPO, type GitRepoInfo } from "./finding/repo";
import RunTasks from "./finding/RunTasks";
import WhereItRuns, { type LocalSchedule } from "./finding/WhereItRuns";
import { SettingsSectionHeader } from "./SettingsPrimitives";

interface FindingJobsSettingsProps {
  settings: AppSettings;
  planUsage: PlanUsage;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onNavigateToLogs?: () => void;
}

/** When jobs are looked for, how many a day, what it costs, and doing it now. */
export function FindingJobsSettings({ settings, planUsage, onChange, onNavigateToLogs }: FindingJobsSettingsProps) {
  const [repoInfo, setRepoInfo] = useState<GitRepoInfo>(NO_REPO);
  const [localDatabase, setLocalDatabase] = useState(false);
  const [localSched, setLocalSched] = useState<LocalSchedule | null>(null);
  const resumes = resolveDailyLimits(settings).resumes;

  const loadSchedule = useCallback(async () => {
    try {
      const res = await fetch("/api/system/local-schedule", { cache: "no-store" });
      if (res.ok) setLocalSched(await res.json());
    } catch {
      // The buttons still work without it.
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void loadSchedule();
    fetch("/api/setup/github")
      .then((res) => res.json())
      .then((data) => {
        if (!mounted || !data) return;
        setLocalDatabase(Boolean(data.localDatabase));
        setRepoInfo({
          detected: data.detected,
          owner: data.owner,
          repo: data.repo || NO_REPO.repo,
          isUpstream: data.isUpstream,
          upstreamOwner: data.upstreamOwner || NO_REPO.upstreamOwner,
          upstreamRepo: data.upstreamRepo || NO_REPO.upstreamRepo,
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [loadSchedule]);

  const saveNumbers = (numbers: Record<string, number>) => onChange("max_jobs_per_search", { ...(settings.max_jobs_per_search ?? {}), ...numbers });

  return (
    <DemoLock note="Looking for jobs works on your own data, so it's turned off in demo mode.">
      <div className="space-y-5">
        <SettingsSectionHeader
          title="Finding jobs"
          description="When Shortlisted looks for jobs, and how many good matches you want."
          action={
            onNavigateToLogs ? (
              <button
                type="button"
                onClick={onNavigateToLogs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <span>View run history</span>
                <ArrowRight className="size-3.5 text-muted-foreground" />
              </button>
            ) : undefined
          }
        />

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <WhereItRuns settings={settings} onChange={onChange} repoInfo={repoInfo} localDatabase={localDatabase} localSched={localSched} onScheduleChanged={loadSchedule} />
          <AppUpdatesCard repoInfo={repoInfo} />
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <DailyNumbers
            sites={planUsage.sources}
            saved={settings.max_jobs_per_search}
            resumes={resumes}
            onGoals={saveNumbers}
            onResumes={(value) => {
              saveNumbers({ daily_resumes: value });
              onChange("jobs_to_customize_per_run", legacyPerRunBatch(value));
            }}
          />
          <CostCard
            model={resolveModelCatalogEntry(settings.llm_provider, settings.llm_model)}
            tier={settings.llm_tier}
            sorts={sorterInUse(settings) === "main"}
            sites={planUsage.sources.length}
            resumes={resumes}
          />
        </div>

        <RunTasks repoInfo={repoInfo} onGitHub={settings.automation_mode === "github"} canRunAll={Boolean(localSched?.supported)} />
      </div>
    </DemoLock>
  );
}
