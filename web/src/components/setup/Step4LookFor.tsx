"use client";

import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  Clock,
  Flame,
  GitFork,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Rocket,
  SlidersHorizontal,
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
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import {
  SetupStepLayout,
  setupCard,
  setupFieldLabel,
  setupGhostButton,
  setupPrimaryButton,
  stepEyebrow,
} from "./SetupLayout";

import { AppSelect } from "@/components/ui/app-select";
import { Checkbox } from "@/components/ui/checkbox";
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
  /** Data is kept on this computer: GitHub cloud runs can't reach it. */
  localDatabase?: boolean;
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

const chipBase = "inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition";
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

export function Step4LookFor({
  initialSettings,
  githubProps,
  localDatabase = false,
  onBack,
  onFinished,
}: Step4LookForProps) {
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

  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // "What are you looking for?" in the user's own words; drives title suggestions and scoring.
  const [intent, setIntent] = useState(
    ((initialSettings?.dream_job_profile as Partial<DreamJobProfile> | undefined)?.search_intent as string) || ""
  );
  const [lastSuggestedFor, setLastSuggestedFor] = useState<string | null>(hasSaved ? intent : null);
  const [readAs, setReadAs] = useState<string | null>(null);

  const suggestTitles = async (useIntent: boolean) => {
    setIsSuggesting(true);
    setQueryError(null);
    try {
      const res = await fetch("/api/setup/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: useIntent ? intent.trim() : "" }),
      });
      const data = await res.json().catch(() => null);
      const s: SearchSuggestions | undefined = data?.suggestions;
      if (!res.ok || !s) throw new Error(data?.error);
      if (s.queries.length > 0) setQueries(s.queries.slice(0, MAX_SEARCH_QUERIES));
      setSuggestedProfile(s.dreamProfile);
      setReadAs(s.readAs || null);
      setLastSuggestedFor(useIntent ? intent.trim() : "");
    } catch {
      toast.error("Couldn't suggest job titles right now", { description: "Add your own below, or try again." });
      setLastSuggestedFor((v) => v ?? "");
    } finally {
      setIsSuggesting(false);
    }
  };

  // "Where" starts with the city from the resume (no AI) when nothing is saved yet.
  useEffect(() => {
    if (initialSettings?.linkedin_location) return;
    let alive = true;
    fetch("/api/base-resume")
      .then((r) => (r.ok ? r.json() : null))
      .then((resume) => {
        const city = typeof resume?.location === "string" ? resume.location.trim() : "";
        if (!alive || !city) return;
        const resolved = resolveGeoLocation(city, null);
        setLocation(resolved.name);
        setGeoId(resolved.geoId);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [initialSettings?.linkedin_location]);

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
        dream_job_profile: {
          ...(mode === "dream_hunter"
            ? buildDreamProfile()
            : ((initialSettings?.dream_job_profile || {}) as Partial<DreamJobProfile>)),
          search_intent: intent.trim(),
        },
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

  const sourcesSummary = [
    "LinkedIn",
    includeCareersFuture && isSingapore ? "MyCareersFuture" : null,
    includeRemoteOk ? "RemoteOK" : null,
    includeAts ? "company pages" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const typesSummary = JOB_TYPE_OPTIONS.filter((t) => jobTypes.includes(t.code))
    .map((t) => t.label)
    .join(", ");

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(4)}
      title="Here's what we'll look for"
      description="Tell us what you want, and we'll suggest job titles from that and your resume."
      footer={
        <>
          <button type="button" onClick={onBack} disabled={isSaving} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          <button
            type="button"
            onClick={handleFinish}
            disabled={isSaving || isSuggesting || queries.length === 0 || !isValidTimezone(timezone)}
            className={`${setupPrimaryButton} ml-auto`}
          >
            {isSaving ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              <>
                <Rocket className="size-4" /> Find my first jobs
              </>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* What are you looking for */}
        <section className={setupCard}>
          <label htmlFor="setup-intent" className={setupFieldLabel}>
            What are you looking for?
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            In your own words. We use it to suggest job titles and to score jobs for you.
          </p>
          <textarea
            id="setup-intent"
            value={intent}
            onChange={(e) => setIntent(e.target.value.slice(0, 600))}
            rows={3}
            placeholder="e.g. Moving into product operations, remote or hybrid, no on-call support roles"
            className="mt-3 w-full resize-none rounded-xl border border-input bg-muted/40 px-3.5 py-3 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void suggestTitles(true)}
              disabled={isSuggesting || !intent.trim() || (lastSuggestedFor !== null && lastSuggestedFor === intent.trim())}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50"
            >
              {isSuggesting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {lastSuggestedFor === null ? "Suggest titles" : "Update titles"}
            </button>
            {lastSuggestedFor === null && (
              <button
                type="button"
                onClick={() => void suggestTitles(false)}
                disabled={isSuggesting}
                className="inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                Skip, use my resume
              </button>
            )}
            <span className="ml-auto text-[11px] tabular-nums text-subtle-foreground">{intent.length}/600</span>
          </div>
        </section>

        {/* Job titles */}
        <section className={setupCard}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="setup-query-input" className={setupFieldLabel}>
              Job titles
            </label>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
              {queries.length}/{MAX_SEARCH_QUERIES}
            </span>
          </div>
          {readAs && !isSuggesting && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground animate-card-enter">
              <Sparkles className="mt-px size-3.5 shrink-0 text-primary" />
              <span>
                We read you as: <span className="text-foreground-secondary">{readAs}</span>
              </span>
            </p>
          )}

          <div className="mt-3 flex min-h-10 flex-wrap gap-2">
            {isSuggesting ? (
              [140, 180, 120].map((w) => (
                <span key={w} className="h-9 animate-pulse rounded-full bg-muted" style={{ width: w }} />
              ))
            ) : queries.length === 0 ? (
              <p className="py-2 text-sm text-subtle-foreground">
                {lastSuggestedFor === null
                  ? "Your job titles show up here. Suggest them above, or type your own."
                  : "Add the job titles you want, like “Product Designer”."}
              </p>
            ) : (
              queries.map((q, idx) => (
                <span
                  key={q}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft pl-3.5 pr-1.5 text-sm font-medium text-primary-soft-foreground animate-pop-in"
                >
                  {q}
                  <button
                    type="button"
                    onClick={() => {
                      setQueries(queries.filter((_, i) => i !== idx));
                      setQueryError(null);
                    }}
                    aria-label={`Remove ${q}`}
                    className="flex size-6 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/15"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))
            )}
          </div>

          {queries.length < MAX_SEARCH_QUERIES && !isSuggesting && (
            <div className="relative mt-3">
              <Plus className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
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
                onBlur={() => queryInput.trim() && addQuery()}
                placeholder="Add a job title and press Enter"
                aria-invalid={Boolean(queryError)}
                className="h-11 w-full rounded-xl border border-input bg-muted/50 pl-10 pr-4 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>
          )}
          {queryError && <p className="mt-2 text-xs text-danger">{queryError}</p>}
        </section>

        {/* Location + workplace */}
        <section className={`${setupCard} grid gap-5 md:grid-cols-2`}>
          <div className="space-y-2.5">
            <p className={`${setupFieldLabel} flex items-center gap-1.5`}>
              <MapPin className="size-4 text-primary" /> Where
            </p>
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
          <div className="space-y-2.5">
            <p className={`${setupFieldLabel} flex items-center gap-1.5`}>
              <Building2 className="size-4 text-primary" /> How you want to work
            </p>
            <div className={`${segmentTrack} w-full`}>
              {WORKPLACE_OPTIONS.map((w) => {
                const on = workplace.includes(w.code);
                return (
                  <button
                    key={w.code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleCode(workplace, setWorkplace, w.code)}
                    className={`${segmentItem(on)} flex-1 justify-center py-1.5`}
                  >
                    {on && <Check className="size-3" />}
                    {w.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Pick one or more.</p>
          </div>
        </section>

        {/* Strategy */}
        <section className={setupCard}>
          <p className={setupFieldLabel}>How should Shortlisted pick jobs for you?</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup">
            {[
              {
                id: "get_hired_fast" as JobSearchMode,
                icon: Zap,
                title: "Get hired fast",
                text: "Jobs you're most qualified for.",
              },
              {
                id: "dream_hunter" as JobSearchMode,
                icon: Flame,
                title: "Find my dream job",
                text: "Also scores how well each job fits what you want.",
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
                  className={`relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                    on
                      ? "border-primary bg-primary-soft/50 ring-2 ring-primary/20"
                      : "border-border/80 hover:border-border-strong hover:bg-muted/40"
                  }`}
                >
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                      on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{opt.title}</span>
                    <span className="block text-xs text-muted-foreground">{opt.text}</span>
                  </span>
                  {on && (
                    <span className="absolute right-3 top-3 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {mode === "dream_hunter" && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground animate-card-enter">
              <Sparkles className="mt-px size-3.5 shrink-0 text-primary" />
              We&apos;ll start from your resume. Fine-tune your dream job anytime in Settings.
            </p>
          )}
        </section>

        {/* More options */}
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-muted/40"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <SlidersHorizontal className="size-4 text-muted-foreground" /> More options
              </span>
              {!moreOpen && (
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {typesSummary} · {sourcesSummary}
                </span>
              )}
            </span>
            <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${moreOpen ? "rotate-180" : ""}`} />
          </button>
          {moreOpen && (
            <div className="space-y-5 border-t border-border/70 px-5 py-4 animate-card-enter">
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
                  {[
                    { label: "LinkedIn", hint: "Always on", checked: true, disabled: true, onChange: () => {} },
                    ...(isSingapore
                      ? [
                          {
                            label: "MyCareersFuture",
                            hint: "Singapore jobs",
                            checked: includeCareersFuture,
                            disabled: false,
                            onChange: setIncludeCareersFuture,
                          },
                        ]
                      : []),
                    { label: "RemoteOK", hint: "Remote jobs worldwide", checked: includeRemoteOk, disabled: false, onChange: setIncludeRemoteOk },
                    { label: "Company career pages", hint: "Companies you pick in Settings", checked: includeAts, disabled: false, onChange: setIncludeAts },
                  ].map((src) => (
                    <label
                      key={src.label}
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                        src.checked ? "border-primary-border bg-primary-soft/40" : "border-border/80 hover:bg-muted/50"
                      } ${src.disabled ? "cursor-default" : "cursor-pointer"}`}
                    >
                      <Checkbox
                        checked={src.checked}
                        disabled={src.disabled}
                        onCheckedChange={(checked) => src.onChange(checked)}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">{src.label}</span>
                        <span className="block text-xs text-muted-foreground">{src.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Schedule */}
        <section className="rounded-2xl border border-hero-primary-border bg-linear-to-r from-hero-primary-start via-hero-primary-mid to-hero-primary-end px-5 py-4">
          {githubConnected ? (
            <p className="flex items-center gap-2.5 text-sm text-foreground-secondary">
              <span className="flex size-8 items-center justify-center rounded-xl bg-card text-primary shadow-xs">
                <GitFork className="size-4" />
              </span>
              Runs every day in the cloud with GitHub.
            </p>
          ) : localSupported ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2.5 text-sm text-foreground-secondary">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-xs">
                    <Clock className="size-4" />
                  </span>
                  <span>
                    Runs daily at <strong className="font-semibold text-foreground">{timeLabel}</strong> on this computer
                    <button
                      type="button"
                      onClick={() => setScheduleOpen((v) => !v)}
                      className="ml-1.5 font-semibold text-primary hover:text-primary-soft-foreground"
                    >
                      {scheduleOpen ? "Done" : "Change"}
                    </button>
                  </span>
                </p>
                {localDatabase ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground/80"
                    title="Running in the cloud with GitHub needs your data in the cloud."
                  >
                    <Lock className="size-3" /> Run in the cloud with GitHub · Needs your data in the cloud
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setGithubOpen(true)}
                    className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Run in the cloud with GitHub instead
                  </button>
                )}
              </div>
              {scheduleOpen && (
                <div className="grid gap-3 animate-card-enter sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-foreground-secondary">
                    <span>Time</span>
                    <AppSelect
                      value={`${scheduleHour}:${scheduleMinute}`}
                      onValueChange={(v) => {
                        const [h, m] = v.split(":").map(Number);
                        setScheduleHour(h);
                        setScheduleMinute(m);
                      }}
                      aria-label="Time"
                      options={allowedTimes.map((slot) => ({
                        value: `${slot.hour24}:${slot.minute}`,
                        label: `${slot.label}${slot.isRecommended ? " (recommended)" : ""}`,
                      }))}
                    />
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
                      className="h-10 w-full rounded-xl border border-input bg-card px-3 text-sm font-normal text-foreground"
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
      </div>

      <GitHubAutomationDialog
        open={githubOpen}
        onOpenChange={setGithubOpen}
        onConnected={() => setGithubConnected(true)}
        {...githubProps}
      />
    </SetupStepLayout>
  );
}
