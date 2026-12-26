"use client";

import { useEffect, useMemo, useState } from "react";
import { GitFork, Globe, Laptop, Lock, MapPin, PauseCircle } from "lucide-react";
import { toast } from "sonner";
import { GitHubAutomationDialog } from "@/components/setup/GitHubAutomationDialog";
import { AppSelect } from "@/components/ui/app-select";
import { getDefaultScheduleTime, isValidTimezone, normalizeTimezone } from "@/lib/schedule-utils";
import type { AppSettings, AutomationMode } from "@/types";
import { SettingsCard } from "../SettingsPrimitives";
import type { GitRepoInfo } from "./repo";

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

export interface LocalSchedule {
  supported: boolean;
  taskLabel: string;
  enabled: boolean;
}

const HOW: Record<AutomationMode, string> = {
  local: "Looks for jobs a little every hour while this computer is on. That is gentler on the job sites than one big search a day.",
  github: "Looks for jobs once a day on GitHub, also when this computer is off.",
  manual: "Looks for jobs only when you press Find new jobs.",
};

/** On this computer, on GitHub, or only when asked. */
export default function WhereItRuns({
  settings,
  onChange,
  repoInfo,
  localDatabase,
  localSched,
  onScheduleChanged,
}: {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  repoInfo: GitRepoInfo;
  /** The data is kept on this computer, so GitHub can't reach it. */
  localDatabase: boolean;
  localSched: LocalSchedule | null;
  onScheduleChanged: () => Promise<void>;
}) {
  const [schedLoading, setSchedLoading] = useState(false);
  const [githubDialogOpen, setGithubDialogOpen] = useState(false);
  const [currentTimeStr, setCurrentTimeStr] = useState("");
  const currentTz = settings.schedule_timezone || "Asia/Singapore";
  const activeAutomationMode: AutomationMode =
    settings.automation_mode ||
    (localSched?.enabled ? "local" : !repoInfo.isUpstream && !localDatabase ? "github" : "manual");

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
        throw new Error(data.error || "Couldn't change where it runs.");
      }
      onChange("automation_mode", nextMode);
      await onScheduleChanged();
      toast.success(
        nextMode === "local"
          ? "Shortlisted now looks for jobs on this computer."
          : nextMode === "github"
          ? "Shortlisted now looks for jobs on GitHub."
          : "Shortlisted now looks for jobs only when you ask."
      );
    } catch (err: any) {
      toast.error(err?.message || "Couldn't change where it runs.");
    } finally {
      setSchedLoading(false);
    }
  };

  const handleTimezoneChange = (newTz: string) => {
    // The search on GitHub still starts at one time a day.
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

  return (
    <SettingsCard className="space-y-5 lg:col-span-7">
      <GitHubAutomationDialog
        open={githubDialogOpen}
        onOpenChange={setGithubDialogOpen}
        onConnected={() => {
          onChange("automation_mode", "github");
          void onScheduleChanged();
          toast.success("Shortlisted now looks for jobs on GitHub.");
        }}
        llmModel={settings.llm_model || undefined}
        llmProvider={settings.llm_provider || undefined}
        llmTier={(settings.llm_tier as "free" | "paid" | undefined) || undefined}
      />
      <div>
        <h3 className="text-sm font-semibold text-foreground">When and where</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{HOW[activeAutomationMode]}</p>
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
            A little every hour while it is on.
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
          <p className="text-xs font-semibold text-foreground">On GitHub</p>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
            {localDatabase ? (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" /> Needs your data in the cloud.
              </span>
            ) : (
              "Also when this computer is off."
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
          <p className="text-xs font-semibold text-foreground">When I ask</p>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
            Only when you ask.
          </p>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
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
        <div className="space-y-1.5 text-xs">
          <p className="font-medium text-foreground-secondary">Last looked for jobs</p>
          <p className="text-muted-foreground">{lastScrapedDisplay}</p>
        </div>
      </div>
    </SettingsCard>
  );
}
