"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  Search,
  Plus,
  X,
  Building,
  Globe,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import {
  AppSettings,
  DreamJobProfile,
  LinkedInRelevanceStrictness,
  LinkedInSortBy,
} from "@/types";
import { LocationCombobox } from "@/components/setup/LocationCombobox";
import { PRESET_GEO_LOCATIONS, GeoLocationItem, resolveGeoLocation } from "@/lib/setup/geoLocations";
import {
  SettingsCard,
  SettingsDisclosure,
  SettingsSectionHeader,
} from "./SettingsPrimitives";

interface JobSearchSettingsProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

export function JobSearchSettings({ settings, onChange }: JobSearchSettingsProps) {
  const [locationsList, setLocationsList] = useState<GeoLocationItem[]>(PRESET_GEO_LOCATIONS);
  const [queryInput, setQueryInput] = useState("");
  const [cfQueryInput, setCfQueryInput] = useState("");
  const [companySlugInput, setCompanySlugInput] = useState("");

  const targetAtsCompanies = Array.isArray(settings.dream_job_profile?.target_ats_companies)
    ? settings.dream_job_profile.target_ats_companies
    : [];

  const baseProfile: DreamJobProfile = {
    target_titles: [],
    target_seniorities: ["mid", "senior"],
    workplace_models: ["remote", "hybrid"],
    favorite_tech_stack: [],
    dealbreaker_tech_stack: [],
    ...(settings.dream_job_profile || {}),
  };

  useEffect(() => {
    fetch("/api/setup/locations")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.locations && Array.isArray(data.locations) && data.locations.length > 0) {
          setLocationsList(data.locations);
        }
      })
      .catch(() => {});
  }, []);

  const handleAddCompanySlug = () => {
    const trimmed = companySlugInput.trim().toLowerCase();
    if (trimmed && !targetAtsCompanies.includes(trimmed)) {
      onChange("dream_job_profile", {
        ...baseProfile,
        target_ats_companies: [...targetAtsCompanies, trimmed],
      });
      setCompanySlugInput("");
    }
  };

  const handleRemoveCompanySlug = (slug: string) => {
    onChange("dream_job_profile", {
      ...baseProfile,
      target_ats_companies: targetAtsCompanies.filter((s) => s !== slug),
    });
  };

  const activeJobTypes = (settings.linkedin_job_type || "F").split(",").filter(Boolean);
  const toggleJobType = (code: string) => {
    let updated = activeJobTypes.includes(code)
      ? activeJobTypes.filter((c) => c !== code)
      : [...activeJobTypes, code];
    if (updated.length === 0) updated = [code];
    onChange("linkedin_job_type", updated.join(","));
  };

  const activeWorkplaceTypes = (settings.linkedin_f_wt || "1,2,3").split(",").filter(Boolean);
  const toggleWorkplaceType = (code: string) => {
    let updated = activeWorkplaceTypes.includes(code)
      ? activeWorkplaceTypes.filter((c) => c !== code)
      : [...activeWorkplaceTypes, code];
    if (updated.length === 0) updated = [code];
    onChange("linkedin_f_wt", updated.join(","));
  };

  const isSingaporeActive = (settings.linkedin_location || "").toLowerCase().includes("singapore");

  const toggleSource = (source: string) => {
    if (source === "careers_future" && !isSingaporeActive) return;
    const current = new Set(settings.scraping_sources);
    if (current.has(source)) {
      if (current.size > 1) current.delete(source);
    } else {
      current.add(source);
    }
    onChange("scraping_sources", Array.from(current));
  };

  const handleLocationSelect = (loc: { name: string; geoId: string }) => {
    const resolved = resolveGeoLocation(loc.name, loc.geoId);
    onChange("linkedin_location", resolved.name);
    onChange("linkedin_geo_id", resolved.geoId);

    if (!resolved.name.toLowerCase().includes("singapore")) {
      const currentSources = new Set(settings.scraping_sources || ["linkedin"]);
      if (currentSources.has("careers_future")) {
        currentSources.delete("careers_future");
        onChange("scraping_sources", Array.from(currentSources));
      }
    }
  };

  const searchQueries = Array.isArray(settings.linkedin_search_queries)
    ? settings.linkedin_search_queries
    : [];

  const handleAddQuery = () => {
    const trimmed = queryInput.trim();
    if (trimmed && !searchQueries.some((q) => q.toLowerCase() === trimmed.toLowerCase())) {
      onChange("linkedin_search_queries", [...searchQueries, trimmed]);
      setQueryInput("");
    }
  };

  const handleRemoveQuery = (indexToRemove: number) => {
    onChange(
      "linkedin_search_queries",
      searchQueries.filter((_, idx) => idx !== indexToRemove)
    );
  };

  const handleMoveQuery = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= searchQueries.length) return;
    const updated = [...searchQueries];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    onChange("linkedin_search_queries", updated);
  };

  const cfQueries = Array.isArray(settings.careers_future_search_queries)
    ? settings.careers_future_search_queries
    : [];

  const handleAddCfQuery = () => {
    const trimmed = cfQueryInput.trim();
    if (trimmed && !cfQueries.some((q) => q.toLowerCase() === trimmed.toLowerCase())) {
      onChange("careers_future_search_queries", [...cfQueries, trimmed]);
      setCfQueryInput("");
    }
  };

  const handleRemoveCfQuery = (indexToRemove: number) => {
    onChange(
      "careers_future_search_queries",
      cfQueries.filter((_, idx) => idx !== indexToRemove)
    );
  };

  const isLinkedinActive = settings.scraping_sources.includes("linkedin");
  const isCfActive = isSingaporeActive && settings.scraping_sources.includes("careers_future");
  const isRemoteOkActive = settings.scraping_sources.includes("remote_ok");
  const isAtsActive = settings.scraping_sources.includes("ats");

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Job search"
        description="Choose which job boards to scan, where you want to work, and what roles to look for."
        action={
          <Link
            href="/resume-studio"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary hover:bg-muted hover:text-foreground transition-colors"
          >
            <span>Edit master resume</span>
            <ExternalLink className="size-3.5 text-muted-foreground" />
          </Link>
        }
      />

      {/* 1. Job Boards */}
      <SettingsCard className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Job boards</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select at least one source to include in your daily job scan.
            </p>
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            {settings.scraping_sources.length} active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* LinkedIn */}
          <button
            type="button"
            onClick={() => toggleSource("linkedin")}
            aria-pressed={isLinkedinActive}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              isLinkedinActive
                ? "border-primary bg-primary-soft/35 ring-1 ring-primary/20"
                : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-info text-info-foreground text-xs font-bold">
                in
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">LinkedIn</p>
                <p className="text-xs text-muted-foreground truncate">
                  Global job listings across industries
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isLinkedinActive
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {isLinkedinActive ? "Active" : "Off"}
            </span>
          </button>

          {/* MyCareersFuture */}
          <button
            type="button"
            onClick={() => isSingaporeActive && toggleSource("careers_future")}
            disabled={!isSingaporeActive}
            aria-pressed={isCfActive}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${
              !isSingaporeActive
                ? "border-border bg-muted/50 opacity-60 cursor-not-allowed"
                : isCfActive
                ? "border-primary bg-primary-soft/35 ring-1 ring-primary/20 cursor-pointer"
                : "border-border bg-card hover:bg-muted/60 cursor-pointer"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger text-danger-foreground text-xs font-bold">
                SG
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-foreground">MyCareersFuture</p>
                  {!isSingaporeActive && (
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Singapore only
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  {isSingaporeActive
                    ? "Singapore national jobs portal"
                    : "Available when location is Singapore"}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isCfActive
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {isCfActive ? "Active" : "Off"}
            </span>
          </button>

          {/* RemoteOK */}
          <button
            type="button"
            onClick={() => toggleSource("remote_ok")}
            aria-pressed={isRemoteOkActive}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              isRemoteOkActive
                ? "border-primary bg-primary-soft/35 ring-1 ring-primary/20"
                : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success text-success-foreground">
                <Globe className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">RemoteOK</p>
                <p className="text-xs text-muted-foreground truncate">
                  Remote tech roles worldwide
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isRemoteOkActive
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {isRemoteOkActive ? "Active" : "Off"}
            </span>
          </button>

          {/* Direct ATS Boards */}
          <button
            type="button"
            onClick={() => toggleSource("ats")}
            aria-pressed={isAtsActive}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              isAtsActive
                ? "border-primary bg-primary-soft/35 ring-1 ring-primary/20"
                : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-purple text-purple-foreground">
                <Building className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Company career pages</p>
                <p className="text-xs text-muted-foreground truncate">
                  Greenhouse, Lever &amp; Ashby boards
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isAtsActive
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {isAtsActive ? "Active" : "Off"}
            </span>
          </button>
        </div>

        {/* Direct ATS Company Slugs */}
        {isAtsActive && (
          <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Target companies</p>
                <p className="text-xs text-muted-foreground">
                  Add company board slugs from Greenhouse, Lever, or Ashby (for example:{" "}
                  <span className="font-mono text-foreground-secondary">stripe</span>,{" "}
                  <span className="font-mono text-foreground-secondary">figma</span>,{" "}
                  <span className="font-mono text-foreground-secondary">grab</span>).
                </p>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {targetAtsCompanies.length} added
              </span>
            </div>

            {targetAtsCompanies.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {targetAtsCompanies.map((slug) => (
                  <span
                    key={slug}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-purple-border bg-purple-soft px-2.5 py-1 text-xs font-medium text-purple-soft-foreground"
                  >
                    <span>{slug}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCompanySlug(slug)}
                      aria-label={`Remove ${slug}`}
                      className="rounded p-0.5 hover:bg-purple/15 transition-colors cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                placeholder="e.g. stripe, figma, airwallex"
                value={companySlugInput}
                onChange={(e) => setCompanySlugInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCompanySlug();
                  }
                }}
                className="flex-1 rounded-xl border border-input bg-card px-3 py-2 text-xs text-foreground placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={handleAddCompanySlug}
                disabled={!companySlugInput.trim()}
                className="rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>
        )}
      </SettingsCard>

      {/* 2. 2-Column Split: Location & Filters (left) + Job Titles (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Location & Search Filters */}
        <SettingsCard className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Location</h3>
            <p className="text-xs text-muted-foreground">
              Country, city, or region where you want to find jobs.
            </p>
            <LocationCombobox
              locations={locationsList}
              selectedLocation={settings.linkedin_location}
              onSelect={handleLocationSelect}
            />
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Search filters</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Used when fetching listings from job boards.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-foreground-secondary">
                Work style
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { code: "1", label: "On-site" },
                  { code: "2", label: "Remote" },
                  { code: "3", label: "Hybrid" },
                ].map((item) => {
                  const isSelected = activeWorkplaceTypes.includes(item.code);
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => toggleWorkplaceType(item.code)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted/60 text-foreground-secondary hover:bg-muted"
                      }`}
                    >
                      {isSelected && <Check className="size-3.5" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-foreground-secondary">
                Job type
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { code: "F", label: "Full-time" },
                  { code: "C", label: "Contract" },
                  { code: "P", label: "Part-time" },
                  { code: "I", label: "Internship" },
                ].map((item) => {
                  const isSelected = activeJobTypes.includes(item.code);
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => toggleJobType(item.code)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted/60 text-foreground-secondary hover:bg-muted"
                      }`}
                    >
                      {isSelected && <Check className="size-3.5" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SettingsCard>

        {/* What the user is looking for (used for title suggestions and scoring) */}
        <SettingsCard className="lg:col-span-12 space-y-2">
          <div>
            <label htmlFor="settings-search-intent" className="text-sm font-semibold text-foreground">
              What are you looking for?
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              In your own words. Find my dream job counts it in the dream score; Get Hired Fast adds a note to jobs
              that clash with it.
            </p>
          </div>
          <textarea
            id="settings-search-intent"
            rows={3}
            value={(baseProfile.search_intent as string | undefined) || ""}
            onChange={(e) =>
              onChange("dream_job_profile", { ...baseProfile, search_intent: e.target.value.slice(0, 600) })
            }
            placeholder="e.g. Moving into product operations, remote or hybrid, no on-call support roles"
            className="w-full resize-none rounded-xl border border-input bg-muted/40 px-3.5 py-2.5 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </SettingsCard>

        {/* Target Job Titles */}
        <SettingsCard className="lg:col-span-7 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Job titles to search</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Ordered by priority — #1 is checked first. Aim for 3 to 5 titles for best results.
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                searchQueries.length >= 3 && searchQueries.length <= 5
                  ? "border-success-border bg-success-soft text-success-soft-foreground"
                  : "border-border bg-muted text-muted-foreground"
              }`}
            >
              {searchQueries.length} {searchQueries.length === 1 ? "title" : "titles"}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 min-h-[36px]">
            {searchQueries.length === 0 ? (
              <p className="text-xs text-subtle-foreground italic py-1">
                No job titles yet. Add one below to get started.
              </p>
            ) : (
              searchQueries.map((q, idx) => (
                <span
                  key={`${q}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary-border bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary-soft-foreground"
                >
                  <span className="rounded bg-primary/12 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    #{idx + 1}
                  </span>
                  <Search className="size-3 text-primary" />
                  <span>{q}</span>
                  <span className="ml-0.5 inline-flex items-center gap-0.5 border-l border-primary-border pl-1">
                    <button
                      type="button"
                      onClick={() => handleMoveQuery(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${q} up`}
                      title="Higher priority"
                      className="rounded p-0.5 hover:bg-primary/12 transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveQuery(idx, 1)}
                      disabled={idx === searchQueries.length - 1}
                      aria-label={`Move ${q} down`}
                      title="Lower priority"
                      className="rounded p-0.5 hover:bg-primary/12 transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuery(idx)}
                      aria-label={`Remove ${q}`}
                      title="Remove"
                      className="rounded p-0.5 hover:bg-primary/12 transition-colors cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                </span>
              ))
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddQuery();
                }
              }}
              placeholder="e.g. Software Engineer, Product Designer (press Enter)"
              className="flex-1 rounded-xl border border-input bg-muted/50 px-3.5 py-2 text-xs sm:text-sm text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              disabled={!queryInput.trim()}
              onClick={handleAddQuery}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </button>
          </div>

          {/* MyCareersFuture keywords (only shown when active) */}
          {isCfActive && (
            <div className="border-t border-border pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    MyCareersFuture keywords
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Specific search terms used on Singapore&apos;s MyCareersFuture portal.
                  </p>
                </div>
                <span className="text-xs font-medium text-muted-foreground">
                  {cfQueries.length} set
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {cfQueries.map((q, idx) => (
                  <span
                    key={`${q}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground-secondary"
                  >
                    <span>{q}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCfQuery(idx)}
                      aria-label={`Remove ${q}`}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={cfQueryInput}
                  onChange={(e) => setCfQueryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCfQuery();
                    }
                  }}
                  placeholder="e.g. Full Stack Developer (press Enter)"
                  className="flex-1 rounded-xl border border-input bg-muted/50 px-3.5 py-2 text-xs text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  disabled={!cfQueryInput.trim()}
                  onClick={handleAddCfQuery}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}
        </SettingsCard>
      </div>

      {/* 3. Advanced Search Options */}
      <SettingsDisclosure
        label="Advanced search options"
        hint="Filter strictness, sort order, location ID"
      >
        <div className="space-y-5">
          <div className="space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-foreground">
                Title filter strictness
              </p>
              <p className="text-xs text-muted-foreground">
                Controls how closely job titles must match yours before full descriptions are fetched.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: "strict",
                    label: "Strict",
                    badge: "Focused",
                    desc: "Only direct title, domain, and level matches.",
                  },
                  {
                    id: "balanced",
                    label: "Balanced",
                    badge: "Recommended",
                    desc: "Skips unrelated roles while keeping close fits.",
                  },
                  {
                    id: "broad",
                    label: "Broad",
                    badge: "Wider net",
                    desc: "More discovery; only drops clear mismatches.",
                  },
                ] as const
              ).map((opt) => {
                const activeStrictness: LinkedInRelevanceStrictness =
                  settings.linkedin_relevance_strictness || "balanced";
                const isSelected = activeStrictness === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange("linkedin_relevance_strictness", opt.id)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "border-primary bg-primary-soft/60 ring-1 ring-primary/20"
                        : "border-border bg-card hover:bg-muted/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{opt.label}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          isSelected
                            ? "bg-primary/12 text-primary-soft-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-border pt-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">LinkedIn sort order</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "relevance", label: "Most relevant" },
                    { id: "recent", label: "Newest first" },
                  ] as { id: LinkedInSortBy; label: string }[]
                ).map((opt) => {
                  const activeSort: LinkedInSortBy = settings.linkedin_sort_by || "relevance";
                  const isSelected = activeSort === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange("linkedin_sort_by", opt.id)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground-secondary hover:bg-muted"
                      }`}
                    >
                      {isSelected && <Check className="size-3.5" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {settings.linkedin_geo_id && (
              <div className="text-xs text-muted-foreground sm:text-right">
                <span className="block text-[11px] text-subtle-foreground">LinkedIn location ID</span>
                <span className="font-mono font-semibold text-foreground-secondary">
                  {settings.linkedin_geo_id}
                </span>
              </div>
            )}
          </div>
        </div>
      </SettingsDisclosure>
    </div>
  );
}
