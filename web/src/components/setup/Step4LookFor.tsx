"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Flame,
  GitFork,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { AppSettings, DreamJobProfile, JobSearchMode } from "@/types";
import { PRESET_GEO_LOCATIONS, GeoLocationItem, resolveGeoLocation } from "@/lib/setup/geoLocations";
import { getAllowedExecutionTimes, getDefaultScheduleTime, isValidTimezone } from "@/lib/schedule-utils";
import { MAX_SEARCH_QUERIES, MIN_SEARCH_QUERIES, hasSavedPreferences } from "@/lib/setup/setupSteps";
import type { SearchSuggestions } from "@/lib/setup/searchSuggestions";
import { LocationCombobox } from "./LocationCombobox";
import { GitHubAutomationDialog } from "./GitHubAutomationDialog";

export type FinishedAutomationMode = "local" | "github" | "manual";

interface GitHubDialogProps {
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTier?: "free" | "paid";
  llmProvider?: string;
  initialJobsPerDay?: number;
  initialResumesPerDay?: number;
}

interface Step4LookForProps {
  initialSettings?: AppSettings | null;
  githubProps: GitHubDialogProps;
  onBack: () => void;
  /**
   * Everything is saved and setup is marked complete; start the first run.
   * startedAt is taken before saving so a run kicked off by enabling the schedule still counts.
   */
  onFinished: (startedAt: string, mode: FinishedAutomationMode) => void;
}

const WORKPLACE_OPTIONS = [
  { code: "2", label: "Remote", model: "remote" },
  { code: "3", label: "Hybrid", model: "hybrid" },
  { code: "1", label: "On-site", model: "onsite" },
] as const;

const JOB_TYPE_OPTIONS = [
  { code: "F", label: "Full-time" },
  { code: "C", label: "Contract" },
  { code: "P", label: "Part-time" },
  { code: "I", label: "Internship" },
] as const;

const chipBase = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition";
const chipOn = "border-primary bg-primary text-primary-foreground shadow-sm";
const chipOff = "border-border bg-muted text-foreground-secondary hover:bg-surface-raised";

function detectTimezone(saved?: string | null): string {
  if (saved && isValidTimezone(saved)) return saved;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimezone(tz)) return tz;
  } catch {}
  return "Asia/Singapore";
}

function splitCodes(value: string | null | undefined, fallback: string[]): string[] {
  const codes = (value || "").split(",").map((c) => c.trim()).filter(Boolean);
  return codes.length > 0 ? codes : fallback;
}

export function Step4LookFor({ initialSettings, githubProps, onBack, onFinished }: Step4LookForProps) {
  const hasSaved = hasSavedPreferences(initialSettings);

  // --- What to search ---
  const [queries, setQueries] = useState<string[]>(() =>
    hasSaved ? (initialSettings?.linkedin_search_queries as string[]) : []
  );
  const [queryInput, setQueryInput] = useState("");
  const [queryError, setQueryError] = useState<string | null>(null);
  const [locationList, setLocationList] = useState<GeoLocationItem[]>(PRESET_GEO_LOCATIONS);
  const [location, setLocation] = useState(initialSettings?.linkedin_location || "");
  const [geoId, setGeoId] = useState(initialSettings?.linkedin_geo_id || "");
  const [workplace, setWorkplace] = useState<string[]>(() => splitCodes(initialSettings?.linkedin_f_wt, ["1", "2", "3"]));

  // --- More options ---
  const [moreOpen, setMoreOpen] = useState(false);
  const [jobTypes, setJobTypes] = useState<string[]>(() => splitCodes(initialSettings?.linkedin_job_type, ["F"]));
  const savedSources = initialSettings?.scraping_sources;
  const [includeCareersFuture, setIncludeCareersFuture] = useState(savedSources?.includes("careers_future") ?? true);
  const [includeRemoteOk, setIncludeRemoteOk] = useState(savedSources?.includes("remote_ok") ?? false);
  const [includeAts, setIncludeAts] = useState(savedSources?.includes("ats") ?? false);

  // --- Strategy ---
  const [mode, setMode] = useState<JobSearchMode>(initialSettings?.job_search_mode || "get_hired_fast");
  const [suggestedProfile, setSuggestedProfile] = useState<SearchSuggestions["dreamProfile"] | null>(null);

  // --- Schedule ---
  const [timezone, setTimezone] = useState(() => detectTimezone(initialSettings?.schedule_timezone));
  const defaultTime = useMemo(() => getDefaultScheduleTime(timezone), [timezone]);
  const [scheduleHour, setScheduleHour] = useState<number>(
    typeof initialSettings?.schedule_hour === "number" ? initialSettings.schedule_hour : defaultTime.hour
  );
  const [scheduleMinute, setScheduleMinute] = useState<number>(
    typeof initialSettings?.schedule_minute === "number" ? initialSettings.schedule_minute : defaultTime.minute
  );
  const allowedTimes = useMemo(() => getAllowedExecutionTimes(timezone), [timezone]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [localSupported, setLocalSupported] = useState(true);
  const [githubConnected, setGithubConnected] = useState(initialSettings?.automation_mode === "github");
  const [githubOpen, setGithubOpen] = useState(false);

  const [isSuggesting, setIsSuggesting] = useState(!hasSaved);
  const [isSaving, setIsSaving] = useState(false);

  // Prefill from the resume when nothing is saved yet.
  const didSuggest = useRef(false);
  useEffect(() => {
    if (hasSaved || didSuggest.current) return;
    didSuggest.current = true;
    fetch("/api/setup/suggestions", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const s: SearchSuggestions | undefined = data?.suggestions;
        if (!s) return;
        if (s.queries.length > 0) setQueries(s.queries.slice(0, MAX_SEARCH_QUERIES));
        if (s.location) {
          const resolved = resolveGeoLocation(s.location, null);
          setLocation(resolved.name);
          setGeoId(resolved.geoId);
        }
        setSuggestedProfile(s.dreamProfile);
      })
      .catch(() => {})
      .finally(() => setIsSuggesting(false));
  }, [hasSaved]);

  useEffect(() => {
    let alive = true;
    fetch("/api/setup/locations")
      .then((r) => r.json())
      .then((data) => {
        if (alive && Array.isArray(data?.locations) && data.locations.length > 0) setLocationList(data.locations);
      })
      .catch(() => {});
    fetch("/api/system/local-schedule")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && data) setLocalSupported(Boolean(data.supported));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const isSingapore = location.toLowerCase().includes("singapore");

  const addQuery = () => {
    const title = queryInput.trim();
    if (!title) return;
    if (queries.length >= MAX_SEARCH_QUERIES) {
      setQueryError(`You can search for up to ${MAX_SEARCH_QUERIES} job titles.`);
      return;
    }
    if (queries.some((q) => q.toLowerCase() === title.toLowerCase())) {
      setQueryError(`"${title}" is already on the list.`);
      return;
    }
    setQueries([...queries, title]);
    setQueryInput("");
    setQueryError(null);
  };

  const toggleCode = (list: string[], setList: (v: string[]) => void, code: string) => {
    if (list.includes(code)) {
      if (list.length === 1) return; // keep at least one
      setList(list.filter((c) => c !== code));
    } else {
      setList([...list, code]);
    }
  };

  const timeLabel =
    allowedTimes.find((t) => t.hour24 === scheduleHour && t.minute === scheduleMinute)?.label ||
    `${String(scheduleHour).padStart(2, "0")}:${String(scheduleMinute).padStart(2, "0")}`;

  const buildDreamProfile = (): DreamJobProfile => {
    const saved = (initialSettings?.dream_job_profile || {}) as Partial<DreamJobProfile>;
    const pick = (savedList: unknown, fallback: string[]) =>
      Array.isArray(savedList) && savedList.length > 0 ? (savedList as string[]) : fallback;
    return {
      ...saved,
      target_titles: pick(saved.target_titles, queries),
      target_seniorities: pick(saved.target_seniorities, suggestedProfile?.target_seniorities ?? ["mid", "senior"]),
      workplace_models: pick(
        saved.workplace_models,
        WORKPLACE_OPTIONS.filter((w) => workplace.includes(w.code)).map((w) => w.model)
      ),
      favorite_tech_stack: pick(saved.favorite_tech_stack, suggestedProfile?.favorite_tech_stack ?? []),
      dealbreaker_tech_stack: Array.isArray(saved.dealbreaker_tech_stack) ? saved.dealbreaker_tech_stack : [],
      salary_floor_min: saved.salary_floor_min ?? null,
      salary_floor_currency: saved.salary_floor_currency || "SGD",
      salary_floor_period: saved.salary_floor_period || "month",
    };
  };

  const postJson = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) throw new Error(data?.error || "Something went wrong while saving.");
    return data;
  };

  const handleFinish = async () => {
    if (queries.length < MIN_SEARCH_QUERIES) {
      setQueryError("Add at least one job title to search for.");
      return;
    }
    if (!location.trim()) {
      toast.error("Choose where you want to work.");
      return;
    }

    const startedAt = new Date().toISOString();
    setIsSaving(true);
    try {
      const resolved = resolveGeoLocation(location.trim(), geoId);
      const sources = ["linkedin"];
      if (includeCareersFuture && resolved.name.toLowerCase().includes("singapore")) sources.push("careers_future");
      if (includeRemoteOk) sources.push("remote_ok");
      if (includeAts) sources.push("ats");

      await postJson("/api/setup/preferences", {
        linkedinSearchQueries: queries,
        linkedinLocation: resolved.name,
        linkedinGeoId: resolved.geoId,
        linkedinJobType: jobTypes.join(","),
        linkedinFWt: workplace.join(","),
        scrapingSources: sources,
        scheduleTimezone: timezone,
        scheduleHour,
        scheduleMinute,
      });

      const automationMode: FinishedAutomationMode = githubConnected ? "github" : localSupported ? "local" : "manual";
      await postJson("/api/settings", {
        job_search_mode: mode,
        ...(mode === "dream_hunter" ? { dream_job_profile: buildDreamProfile() } : {}),
        schedule_timezone: timezone,
        schedule_hour: scheduleHour,
        schedule_minute: scheduleMinute,
        automation_mode: automationMode,
      });

      if (automationMode === "local") {
        try {
          await postJson("/api/system/local-schedule", { action: "enable" });
        } catch {
          toast.warning("Daily runs aren't on yet", {
            description: "You can turn them on in Settings → Schedule.",
          });
        }
      }

      await postJson("/api/setup/finish", {});
      onFinished(startedAt, automationMode);
    } catch (err: any) {
      toast.error(err?.message || "Could not save. Please try again.");
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Search className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">Here&apos;s what we&apos;ll look for</h2>
          <p className="text-xs text-muted-foreground">
            {isSuggesting
              ? "Picking job titles from your resume…"
              : "We filled this in from your resume. Change anything that's off."}
          </p>
        </div>
      </div>

      {/* Job titles */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="setup-query-input" className="text-sm font-semibold text-foreground">
            Job titles
          </label>
          <span className="text-xs text-muted-foreground">
            {queries.length} of {MAX_SEARCH_QUERIES}
          </span>
        </div>

        <div className="flex min-h-9 flex-wrap gap-2">
          {isSuggesting ? (
            [0, 1, 2].map((i) => <span key={i} className="h-8 w-36 animate-pulse rounded-full bg-muted" />)
          ) : queries.length === 0 ? (
            <p className="py-1.5 text-xs text-subtle-foreground">Add the job titles you want, like “Product Designer”.</p>
          ) : (
            queries.map((q, idx) => (
              <span
                key={q}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft py-1.5 pl-3 pr-1.5 text-xs font-semibold text-primary-soft-foreground"
              >
                {q}
                <button
                  type="button"
                  onClick={() => {
                    setQueries(queries.filter((_, i) => i !== idx));
                    setQueryError(null);
                  }}
                  aria-label={`Remove ${q}`}
                  className="rounded-full p-0.5 text-primary hover:bg-primary/12"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))
          )}
        </div>

        {queries.length < MAX_SEARCH_QUERIES && !isSuggesting && (
          <div className="flex gap-2">
            <input
              id="setup-query-input"
              type="text"
              value={queryInput}
              onChange={(e) => {
                setQueryInput(e.target.value);
                setQueryError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addQuery();
                }
              }}
              placeholder="Add a job title and press Enter"
              aria-invalid={Boolean(queryError)}
              className="flex-1 rounded-xl border border-input bg-muted px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:bg-card focus:ring-2 focus:ring-primary"
            />
            <button
              type="button"
              onClick={addQuery}
              className="flex items-center gap-1.5 rounded-xl border border-border-strong px-4 py-2.5 text-xs font-semibold text-foreground-secondary hover:bg-muted"
            >
              <Plus className="size-3.5" /> Add
            </button>
          </div>
        )}
        {queryError && <p className="text-xs text-danger">{queryError}</p>}
      </section>

      {/* Location + workplace */}
      <section className="grid gap-5 rounded-2xl border border-border bg-card p-5 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Where</p>
          <LocationCombobox
            locations={locationList}
            selectedLocation={location}
            onSelect={(loc) => {
              const resolved = resolveGeoLocation(loc.name, loc.geoId);
              setLocation(resolved.name);
              setGeoId(resolved.geoId);
            }}
          />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">How you want to work</p>
          <div className="flex flex-wrap gap-2">
            {WORKPLACE_OPTIONS.map((w) => {
              const on = workplace.includes(w.code);
              return (
                <button
                  key={w.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCode(workplace, setWorkplace, w.code)}
                  className={`${chipBase} ${on ? chipOn : chipOff}`}
                >
                  {on && <Check className="size-3" />}
                  {w.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* More options */}
      <section className="rounded-2xl border border-border bg-card">
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left"
        >
          <span className="text-sm font-semibold text-foreground">More options</span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            Job types and job sites
            <ChevronDown className={`size-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
          </span>
        </button>
        {moreOpen && (
          <div className="space-y-5 border-t border-border px-5 py-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground-secondary">Job types</p>
              <div className="flex flex-wrap gap-2">
                {JOB_TYPE_OPTIONS.map((t) => {
                  const on = jobTypes.includes(t.code);
                  return (
                    <button
                      key={t.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleCode(jobTypes, setJobTypes, t.code)}
                      className={`${chipBase} ${on ? chipOn : chipOff}`}
                    >
                      {on && <Check className="size-3" />}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground-secondary">Job sites</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-xs text-foreground-secondary">
                  <input type="checkbox" checked disabled className="size-4" />
                  LinkedIn (always on)
                </label>
                {isSingapore && (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-xs text-foreground-secondary hover:bg-muted">
                    <input
                      type="checkbox"
                      checked={includeCareersFuture}
                      onChange={(e) => setIncludeCareersFuture(e.target.checked)}
                      className="size-4"
                    />
                    MyCareersFuture (Singapore)
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-xs text-foreground-secondary hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={includeRemoteOk}
                    onChange={(e) => setIncludeRemoteOk(e.target.checked)}
                    className="size-4"
                  />
                  RemoteOK (remote jobs worldwide)
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-xs text-foreground-secondary hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={includeAts}
                    onChange={(e) => setIncludeAts(e.target.checked)}
                    className="size-4"
                  />
                  Company career pages you pick
                </label>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Strategy */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <p className="text-sm font-semibold text-foreground">How should JobTrack pick jobs for you?</p>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {[
            {
              id: "get_hired_fast" as JobSearchMode,
              icon: Zap,
              title: "Get hired fast",
              text: "Show the jobs you're most qualified for.",
            },
            {
              id: "dream_hunter" as JobSearchMode,
              icon: Flame,
              title: "Find my dream job",
              text: "Also score how well each job fits what you want.",
            },
          ].map((opt) => {
            const on = mode === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMode(opt.id)}
                className={`flex items-start gap-3 rounded-xl border-2 p-3.5 text-left transition ${
                  on ? "border-primary bg-primary-soft/40" : "border-border hover:border-border-strong"
                }`}
              >
                <Icon className={`mt-0.5 size-4 shrink-0 ${on ? "text-primary" : "text-muted-foreground"}`} />
                <span>
                  <span className="block text-sm font-semibold text-foreground">{opt.title}</span>
                  <span className="block text-xs text-muted-foreground">{opt.text}</span>
                </span>
              </button>
            );
          })}
        </div>
        {mode === "dream_hunter" && (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="mt-px size-3.5 shrink-0 text-primary" />
            We&apos;ll start from your resume. Fine-tune your dream job anytime in Settings.
          </p>
        )}
      </section>

      {/* Schedule */}
      <section className="rounded-2xl border border-border bg-muted/40 px-5 py-3.5">
        {githubConnected ? (
          <p className="flex items-center gap-2 text-sm text-foreground-secondary">
            <GitFork className="size-4 text-primary" />
            Runs every day in the cloud with GitHub.
          </p>
        ) : localSupported ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm text-foreground-secondary">
                <Clock className="size-4 text-primary" />
                Runs daily at <strong className="font-semibold text-foreground">{timeLabel}</strong> on this computer
                <button
                  type="button"
                  onClick={() => setScheduleOpen((v) => !v)}
                  className="font-semibold text-primary hover:text-primary-soft-foreground"
                >
                  · {scheduleOpen ? "Done" : "Change"}
                </button>
              </p>
              <button
                type="button"
                onClick={() => setGithubOpen(true)}
                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Run in the cloud with GitHub instead
              </button>
            </div>
            {scheduleOpen && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-semibold text-foreground-secondary">
                  <span>Time</span>
                  <select
                    value={`${scheduleHour}:${scheduleMinute}`}
                    onChange={(e) => {
                      const [h, m] = e.target.value.split(":").map(Number);
                      setScheduleHour(h);
                      setScheduleMinute(m);
                    }}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal text-foreground"
                  >
                    {allowedTimes.map((slot) => (
                      <option key={`${slot.hour24}:${slot.minute}`} value={`${slot.hour24}:${slot.minute}`}>
                        {slot.label}
                        {slot.isRecommended ? " (recommended)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-semibold text-foreground-secondary">
                  <span>Time zone</span>
                  <input
                    value={timezone}
                    onChange={(e) => {
                      const tz = e.target.value;
                      setTimezone(tz);
                      if (isValidTimezone(tz)) {
                        const def = getDefaultScheduleTime(tz);
                        setScheduleHour(def.hour);
                        setScheduleMinute(def.minute);
                      }
                    }}
                    aria-invalid={!isValidTimezone(timezone)}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-normal text-foreground"
                  />
                </label>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-foreground-secondary">Automatic daily runs aren&apos;t available here.</p>
            <button
              type="button"
              onClick={() => setGithubOpen(true)}
              className="text-xs font-semibold text-primary hover:text-primary-soft-foreground"
            >
              Run in the cloud with GitHub
            </button>
          </div>
        )}
      </section>

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onBack}
          disabled={isSaving}
          className="rounded-xl border border-border-strong px-5 py-3 text-xs font-semibold text-foreground-secondary transition hover:bg-muted"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleFinish}
          disabled={isSaving || isSuggesting || !isValidTimezone(timezone)}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-md shadow-primary/20 transition hover:bg-primary/90 disabled:bg-border-strong"
        >
          {isSaving ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving…
            </>
          ) : (
            <>
              Find my first jobs <ArrowRight className="size-4" />
            </>
          )}
        </button>
      </div>

      <GitHubAutomationDialog
        open={githubOpen}
        onOpenChange={setGithubOpen}
        onConnected={() => setGithubConnected(true)}
        {...githubProps}
      />
    </div>
  );
}
