"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Laptop,
  GitFork,
  Clock,
  Globe,
  MapPin,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  Calendar,
} from "lucide-react";
import { Step5GitHub } from "./Step5GitHub";
import {
  getAllowedExecutionTimes,
  getDefaultScheduleTime,
  normalizeTimezone,
  isValidTimezone,
} from "@/lib/schedule-utils";

interface Step6AutomationProps {
  onBack: () => void;
  onFinish: () => void;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTier?: "free" | "paid";
  llmProvider?: string;
  initialJobsPerDay?: number;
  initialResumesPerDay?: number;
  initialTimezone?: string;
  initialScheduleHour?: number;
  initialScheduleMinute?: number;
}

const COMMON_TIMEZONES = [
  { value: "Asia/Singapore", label: "Singapore (SGT / UTC+8)" },
  { value: "Asia/Kolkata", label: "India (IST / UTC+5:30)" },
  { value: "America/New_York", label: "US Eastern (EST/EDT / UTC-5)" },
  { value: "America/Chicago", label: "US Central (CST/CDT / UTC-6)" },
  { value: "America/Denver", label: "US Mountain (MST/MDT / UTC-7)" },
  { value: "America/Los_Angeles", label: "US Pacific (PST/PDT / UTC-8)" },
  { value: "Europe/London", label: "London (GMT/BST / UTC+0)" },
  { value: "Europe/Berlin", label: "Central Europe (CET/CEST / UTC+1)" },
  { value: "Asia/Dubai", label: "Dubai (GST / UTC+4)" },
  { value: "Asia/Tokyo", label: "Tokyo (JST / UTC+9)" },
  { value: "Australia/Sydney", label: "Sydney (AEST/AEDT / UTC+10)" },
];

export function Step6Automation(props: Step6AutomationProps) {
  const [mode, setMode] = useState<"local" | "github">("local");
  const [localSupported, setLocalSupported] = useState(true);
  const [unsupportedReason, setUnsupportedReason] = useState<string | null>(null);
  const [taskLabel, setTaskLabel] = useState("Background OS Scheduler");

  const [timezone, setTimezone] = useState<string>(() => {
    if (props.initialTimezone && isValidTimezone(props.initialTimezone)) {
      return props.initialTimezone;
    }
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimezone(detected)) return detected;
    } catch {}
    return "Asia/Singapore";
  });

  const defaultTime = useMemo(() => getDefaultScheduleTime(timezone), [timezone]);
  const [scheduleHour, setScheduleHour] = useState<number>(
    typeof props.initialScheduleHour === "number" ? props.initialScheduleHour : defaultTime.hour
  );
  const [scheduleMinute, setScheduleMinute] = useState<number>(
    typeof props.initialScheduleMinute === "number"
      ? props.initialScheduleMinute
      : defaultTime.minute
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const allowedTimes = useMemo(() => getAllowedExecutionTimes(timezone), [timezone]);

  useEffect(() => {
    let active = true;
    fetch("/api/system/local-schedule")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setLocalSupported(Boolean(data.supported));
        if (!data.supported) {
          setUnsupportedReason(
            data.unsupportedReason || "Local OS scheduling is unavailable here."
          );
          setMode("github");
        }
        if (data.taskLabel) setTaskLabel(data.taskLabel);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleTimezoneChange = (tz: string) => {
    setTimezone(tz);
    const def = getDefaultScheduleTime(tz);
    setScheduleHour(def.hour);
    setScheduleMinute(def.minute);
  };

  const handleDetectTimezone = () => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && isValidTimezone(detected)) {
        handleTimezoneChange(detected);
      }
    } catch {}
  };

  const handleEnableLocalAndFinish = async () => {
    setIsSaving(true);
    setErrorMsg(null);

    try {
      // 1. Save preferred schedule timezone & hour/minute
      const saveRes = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedule_timezone: timezone,
          schedule_hour: scheduleHour,
          schedule_minute: scheduleMinute,
          automation_mode: "local",
        }),
      });
      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save schedule settings.");
      }

      // 2. Register hidden OS background schedule
      const schedRes = await fetch("/api/system/local-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enable" }),
      });
      const schedData = await schedRes.json();
      if (!schedRes.ok || !schedData.success) {
        throw new Error(schedData.error || "Failed to register local background schedule.");
      }

      // 3. Complete setup & open dashboard
      props.onFinish();
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not enable local automation.");
      setIsSaving(false);
    }
  };

  const handleSkipAutomation = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedule_timezone: timezone,
          schedule_hour: scheduleHour,
          schedule_minute: scheduleMinute,
          automation_mode: "manual",
        }),
      });
    } catch {}
    props.onFinish();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Step 6 of 6 • Daily Automation</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Choose How JobTrack Runs Automatically
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Run daily scraping, AI scoring, and resume tailoring silently on your own computer—no GitHub account required—or opt into 24/7 cloud runs via GitHub Actions.
        </p>
      </div>

      {/* Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          disabled={!localSupported}
          onClick={() => setMode("local")}
          className={`text-left p-5 rounded-2xl border-2 transition-all ${
            !localSupported
              ? "opacity-50 cursor-not-allowed border-slate-200 bg-slate-50"
              : mode === "local"
              ? "border-indigo-600 bg-indigo-50/40 shadow-sm cursor-pointer"
              : "border-slate-200 bg-white hover:border-slate-300 cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700">
              <Laptop className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
              Recommended • Zero GitHub
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Local Background Schedule
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Runs silently in the background on this computer (even when JobTrack is closed) and automatically catches up if your laptop was asleep.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode("github")}
          className={`text-left p-5 rounded-2xl border-2 transition-all cursor-pointer ${
            mode === "github"
              ? "border-indigo-600 bg-indigo-50/40 shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
              <GitFork className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              Optional • 24/7 Cloud
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900">
            GitHub Actions (Cloud Fork)
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Runs on GitHub&apos;s servers even when your computer is completely off. Requires a free GitHub account and Personal Access Token.
          </p>
        </button>
      </div>

      {!localSupported && unsupportedReason && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{unsupportedReason}</span>
        </div>
      )}

      {/* Local Schedule Configuration */}
      {mode === "local" && localSupported && (
        <div className="space-y-5">
          <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Daily Run Time ({taskLabel})
                </h3>
              </div>
              <button
                type="button"
                onClick={handleDetectTimezone}
                className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-lg transition inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Detect My Timezone</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  <span>Timezone</span>
                </label>
                <select
                  value={timezone}
                  onChange={(e) => handleTimezoneChange(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 bg-white text-slate-800"
                >
                  {!COMMON_TIMEZONES.some((t) => t.value === timezone) && (
                    <option value={timezone}>{timezone}</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Preferred Daily Run Time</span>
                </label>
                <select
                  value={`${scheduleHour}:${scheduleMinute}`}
                  onChange={(e) => {
                    const [h, m] = e.target.value.split(":").map(Number);
                    setScheduleHour(h);
                    setScheduleMinute(m);
                  }}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 bg-white text-slate-800"
                >
                  {allowedTimes.map((slot) => (
                    <option key={`${slot.hour24}:${slot.minute}`} value={`${slot.hour24}:${slot.minute}`}>
                      {slot.label} {slot.isRecommended ? "(Recommended)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Runs silently (no popup windows)</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Scrapes → Scores → Tailors automatically</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>You can switch to Cloud anytime in Settings</span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={props.onBack}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSkipAutomation}
                disabled={isSaving}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:text-slate-900 font-semibold text-sm cursor-pointer"
              >
                Skip (Manual Runs Only)
              </button>

              <button
                type="button"
                onClick={handleEnableLocalAndFinish}
                disabled={isSaving}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Enabling Schedule...</span>
                  </>
                ) : (
                  <>
                    <span>Enable Local Schedule &amp; Finish</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional GitHub Actions Cloud Mode */}
      {mode === "github" && (
        <div className="pt-2">
          <Step5GitHub
            onBack={props.onBack}
            onFinish={props.onFinish}
            supabaseUrl={props.supabaseUrl}
            supabaseServiceRoleKey={props.supabaseServiceRoleKey}
            llmApiKey={props.llmApiKey}
            llmModel={props.llmModel}
            llmTier={props.llmTier}
            llmProvider={props.llmProvider}
            initialJobsPerDay={props.initialJobsPerDay}
            initialResumesPerDay={props.initialResumesPerDay}
          />
        </div>
      )}
    </div>
  );
}
