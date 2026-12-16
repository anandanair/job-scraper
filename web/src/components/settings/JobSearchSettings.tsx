"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  FileText,
  Search,
  Plus,
  X,
  MapPin,
  Building,
  Globe,
  Laptop,
  ChevronUp,
  ChevronDown,
  ShieldCheck,
  ArrowUpDown,
} from "lucide-react";
import {
  AppSettings,
  DreamJobProfile,
  LinkedInRelevanceStrictness,
  LinkedInSortBy,
} from "@/types";
import { LocationCombobox } from "@/components/setup/LocationCombobox";
import { PRESET_GEO_LOCATIONS, GeoLocationItem, resolveGeoLocation } from "@/lib/setup/geoLocations";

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

  const handleAddCompanySlug = () => {
    const trimmed = companySlugInput.trim().toLowerCase();
    if (trimmed && !targetAtsCompanies.includes(trimmed)) {
      const updated = [...targetAtsCompanies, trimmed];
      onChange("dream_job_profile", {
        ...baseProfile,
        target_ats_companies: updated,
      });
      setCompanySlugInput("");
    }
  };

  const handleRemoveCompanySlug = (slug: string) => {
    const updated = targetAtsCompanies.filter((s) => s !== slug);
    onChange("dream_job_profile", {
      ...baseProfile,
      target_ats_companies: updated,
    });
  };

  // Fetch all locations (including any custom saved locations) from Supabase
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

  // Multi-select for LinkedIn Job Types (F, C, P, I)
  const activeJobTypes = (settings.linkedin_job_type || "F").split(",").filter(Boolean);

  const toggleJobType = (code: string) => {
    let updated: string[];
    if (activeJobTypes.includes(code)) {
      updated = activeJobTypes.filter((c) => c !== code);
      if (updated.length === 0) updated = [code]; // Keep at least one
    } else {
      updated = [...activeJobTypes, code];
    }
    onChange("linkedin_job_type", updated.join(","));
  };

  // Multi-select for LinkedIn Workplace Models (1=On-site, 2=Remote, 3=Hybrid)
  const activeWorkplaceTypes = (settings.linkedin_f_wt || "1,2,3").split(",").filter(Boolean);

  const toggleWorkplaceType = (code: string) => {
    let updated: string[];
    if (activeWorkplaceTypes.includes(code)) {
      updated = activeWorkplaceTypes.filter((c) => c !== code);
      if (updated.length === 0) updated = [code]; // Keep at least one
    } else {
      updated = [...activeWorkplaceTypes, code];
    }
    onChange("linkedin_f_wt", updated.join(","));
  };

  const isSingaporeActive = (settings.linkedin_location || "").toLowerCase().includes("singapore");

  // Scraping platform toggles
  const toggleSource = (source: string) => {
    if (source === "careers_future" && !isSingaporeActive) {
      return; // Cannot enable CareersFuture for non-Singapore locations
    }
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

    // If switching to a non-Singapore location, automatically exclude CareersFuture
    if (!resolved.name.toLowerCase().includes("singapore")) {
      const currentSources = new Set(settings.scraping_sources || ["linkedin"]);
      if (currentSources.has("careers_future")) {
        currentSources.delete("careers_future");
        onChange("scraping_sources", Array.from(currentSources));
      }
    }
  };

  // Tag chip handlers for Target Job Titles
  const searchQueries = Array.isArray(settings.linkedin_search_queries)
    ? settings.linkedin_search_queries
    : [];

  const handleAddQuery = () => {
    const trimmed = queryInput.trim();
    if (trimmed && !searchQueries.some((q) => q.toLowerCase() === trimmed.toLowerCase())) {
      const updated = [...searchQueries, trimmed];
      onChange("linkedin_search_queries", updated);
      setQueryInput("");
    }
  };

  const handleRemoveQuery = (indexToRemove: number) => {
    const updated = searchQueries.filter((_, idx) => idx !== indexToRemove);
    onChange("linkedin_search_queries", updated);
  };

  const handleMoveQuery = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= searchQueries.length) return;
    const updated = [...searchQueries];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    onChange("linkedin_search_queries", updated);
  };

  const handleQueryKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddQuery();
    }
  };

  // CareersFuture Queries if enabled
  const cfQueries = Array.isArray(settings.careers_future_search_queries)
    ? settings.careers_future_search_queries
    : [];

  const handleAddCfQuery = () => {
    const trimmed = cfQueryInput.trim();
    if (trimmed && !cfQueries.some((q) => q.toLowerCase() === trimmed.toLowerCase())) {
      const updated = [...cfQueries, trimmed];
      onChange("careers_future_search_queries", updated);
      setCfQueryInput("");
    }
  };

  const handleRemoveCfQuery = (indexToRemove: number) => {
    const updated = cfQueries.filter((_, idx) => idx !== indexToRemove);
    onChange("careers_future_search_queries", updated);
  };

  return (
    <div className="space-y-6">
      {/* 1. Job Boards / Scraping Platforms */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-4">
        <div>
          <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
            Job Boards
          </label>
          <p className="text-xs text-muted-foreground mt-0.5">
            Active sources scraped during scheduled automation cycles.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* LinkedIn Jobs */}
          <div
            onClick={() => toggleSource("linkedin")}
            className={`p-4 rounded-xl border text-left cursor-pointer transition flex items-center justify-between ${
              settings.scraping_sources.includes("linkedin")
                ? "border-success bg-success-soft/40 ring-1 ring-success/20"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-success text-success-foreground flex items-center justify-center font-bold text-xs shadow-xs">
                in
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">LinkedIn Jobs</p>
                <p className="text-[11px] text-muted-foreground">Global search across millions of listings</p>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                settings.scraping_sources.includes("linkedin")
                  ? "bg-success/12 text-success-soft-foreground border-success-border"
                  : "bg-surface-raised text-muted-foreground border-border"
              }`}
            >
              {settings.scraping_sources.includes("linkedin") ? "Active" : "Disabled"}
            </span>
          </div>

          {/* MyCareersFuture */}
          <div
            onClick={() => isSingaporeActive && toggleSource("careers_future")}
            className={`p-4 rounded-xl border text-left transition flex items-center justify-between ${
              !isSingaporeActive
                ? "border-border bg-muted/60 opacity-60 cursor-not-allowed"
                : settings.scraping_sources.includes("careers_future")
                ? "border-primary bg-primary-soft/40 ring-1 ring-primary/20 cursor-pointer"
                : "border-border bg-card hover:bg-muted cursor-pointer"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-danger text-danger-foreground flex items-center justify-center font-bold text-xs shadow-xs">
                SG
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-bold text-foreground">MyCareersFuture</p>
                  {!isSingaporeActive && (
                    <span className="text-[9px] font-semibold text-warning-soft-foreground bg-warning-soft px-1.5 py-0.5 rounded border border-warning-border">
                      Singapore Only
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {isSingaporeActive
                    ? "Government portal for Singapore listings"
                    : "Only active when Target Location is Singapore"}
                </p>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isSingaporeActive && settings.scraping_sources.includes("careers_future")
                  ? "bg-primary/12 text-primary-soft-foreground border-primary-border"
                  : "bg-surface-raised text-muted-foreground border-border"
              }`}
            >
              {isSingaporeActive && settings.scraping_sources.includes("careers_future") ? "Active" : "Disabled"}
            </span>
          </div>

          {/* RemoteOK */}
          <div
            onClick={() => toggleSource("remote_ok")}
            className={`p-4 rounded-xl border text-left cursor-pointer transition flex items-center justify-between ${
              settings.scraping_sources.includes("remote_ok")
                ? "border-info bg-info-soft/40 ring-1 ring-info/20"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-info text-info-foreground flex items-center justify-center font-bold text-xs shadow-xs">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">RemoteOK</p>
                <p className="text-[11px] text-muted-foreground">100% remote worldwide tech postings feed</p>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                settings.scraping_sources.includes("remote_ok")
                  ? "bg-info/12 text-info-soft-foreground border-info-border"
                  : "bg-surface-raised text-muted-foreground border-border"
              }`}
            >
              {settings.scraping_sources.includes("remote_ok") ? "Active" : "Disabled"}
            </span>
          </div>

          {/* Direct ATS Boards */}
          <div
            onClick={() => toggleSource("ats")}
            className={`p-4 rounded-xl border text-left cursor-pointer transition flex items-center justify-between ${
              settings.scraping_sources.includes("ats")
                ? "border-purple bg-purple-soft/40 ring-1 ring-purple/20"
                : "border-border bg-card hover:bg-muted"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-purple text-purple-foreground flex items-center justify-center font-bold text-xs shadow-xs">
                <Building className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">Direct ATS Boards</p>
                <p className="text-[11px] text-muted-foreground">Greenhouse, Lever, & Ashby company boards</p>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                settings.scraping_sources.includes("ats")
                  ? "bg-purple/12 text-purple-soft-foreground border-purple-border"
                  : "bg-surface-raised text-muted-foreground border-border"
              }`}
            >
              {settings.scraping_sources.includes("ats") ? "Active" : "Disabled"}
            </span>
          </div>
        </div>

        {/* RemoteOK Information Banner when active */}
        {settings.scraping_sources.includes("remote_ok") && (
          <div className="p-3.5 rounded-xl bg-info-soft/70 border border-info-border flex items-start gap-2.5">
            <Globe className="w-4 h-4 text-info shrink-0 mt-0.5" />
            <p className="text-xs text-info-soft-foreground leading-relaxed">
              <strong>RemoteOK feed active:</strong> Scrapes verified remote software & engineering opportunities matching your search queries directly from RemoteOK's public feed. All scraped listings are automatically tagged as <em>Remote Worldwide</em>.
            </p>
          </div>
        )}

        {/* Direct ATS Target Companies Configuration when active */}
        {settings.scraping_sources.includes("ats") && (
          <div className="pt-2 border-t border-border space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
                  Direct ATS Target Companies (Greenhouse / Lever / Ashby)
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Enter company slugs hosted on Greenhouse, Lever, or Ashby (e.g. <code>grab</code>, <code>stripe</code>, <code>figma</code>, <code>carousell</code>, <code>airwallex</code>, <code>anthropic</code>). The daily scraper queries their public job boards directly with zero rate limits.
                </p>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-soft text-purple-soft-foreground border border-purple-border">
                {targetAtsCompanies.length} configured
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1 min-h-[32px]">
              {targetAtsCompanies.map((slug) => (
                <span
                  key={slug}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-soft text-purple-soft-foreground border border-purple-border text-xs font-semibold"
                >
                  <Building className="w-3 h-3 text-purple" />
                  <span>{slug}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCompanySlug(slug)}
                    title="Remove company"
                    className="hover:bg-purple/12 rounded p-0.5 text-purple hover:text-purple-soft-foreground transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
              {targetAtsCompanies.length === 0 && (
                <p className="text-xs text-subtle-foreground italic py-1">
                  No company slugs added yet. Type a slug (e.g. stripe, grab, figma) below and press Add.
                </p>
              )}
            </div>

            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                placeholder="e.g. grab, stripe, figma, carousell"
                value={companySlugInput}
                onChange={(e) => setCompanySlugInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCompanySlug();
                  }
                }}
                className="flex-1 px-3 py-2 text-xs bg-muted border border-border rounded-xl focus:bg-card focus:outline-none focus:ring-2 focus:ring-purple"
              />
              <button
                type="button"
                onClick={handleAddCompanySlug}
                disabled={!companySlugInput.trim()}
                className="px-4 py-2 bg-purple text-purple-foreground rounded-xl text-xs font-bold hover:bg-purple/90 transition-colors shadow-xs disabled:opacity-50"
              >
                Add Company
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Target Location (Search as you type Combobox - Identical to Setup) */}
      <div className="p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-xs space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
              Target Location
            </label>
            {settings.linkedin_geo_id && (
              <span className="text-[11px] font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded border border-border">
                Geo ID: <strong>{settings.linkedin_geo_id}</strong>
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mb-3">
            Search for a country, major metro hub, or add a custom city with its LinkedIn Geo ID.
          </p>
          <LocationCombobox
            locations={locationsList}
            selectedLocation={settings.linkedin_location}
            onSelect={handleLocationSelect}
          />
        </div>
      </div>

      {/* 3. Target Job Titles & Search Keywords (Setup Step 3 Tag Chip UI) */}
      <div className="p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
              Target Job Titles & Search Keywords
            </label>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Ordered by priority (#1 highest). The smart funnel merges candidates across all queries, filters out off-target titles before fetching descriptions, and prioritizes the strongest matches.
            </p>
          </div>
          <span
            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
              searchQueries.length >= 3 && searchQueries.length <= 5
                ? "bg-success-soft text-success-soft-foreground border-success-border"
                : "bg-surface-raised text-foreground-secondary border-border"
            }`}
          >
            {searchQueries.length} {searchQueries.length === 1 ? "title" : "titles"} set
          </span>
        </div>

        {/* Existing tags */}
        <div className="flex flex-wrap gap-2 pt-1 min-h-[36px]">
          {searchQueries.length === 0 ? (
            <p className="text-xs text-subtle-foreground italic py-1">
              No job titles added yet. Type a title below and press Enter or Add.
            </p>
          ) : (
            searchQueries.map((q, idx) => (
              <span
                key={`${q}-${idx}`}
                className="inline-flex items-center gap-1.5 pl-2 pr-2 py-1.5 rounded-lg bg-primary-soft text-primary-soft-foreground border border-primary-border text-xs font-semibold"
              >
                <span className="px-1.5 py-0.5 rounded bg-primary/12 text-primary-soft-foreground font-mono text-[10px] font-bold">
                  #{idx + 1}
                </span>
                <Search className="w-3 h-3 text-primary" />
                <span>{q}</span>
                <span className="inline-flex items-center ml-0.5 border-l border-primary-border pl-1 gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleMoveQuery(idx, -1)}
                    disabled={idx === 0}
                    title="Move priority up"
                    className="hover:bg-primary/12 rounded p-0.5 text-primary hover:text-primary-soft-foreground transition disabled:opacity-30 disabled:pointer-events-none"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveQuery(idx, 1)}
                    disabled={idx === searchQueries.length - 1}
                    title="Move priority down"
                    className="hover:bg-primary/12 rounded p-0.5 text-primary hover:text-primary-soft-foreground transition disabled:opacity-30 disabled:pointer-events-none"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveQuery(idx)}
                    title="Remove"
                    className="hover:bg-primary/12 rounded p-0.5 text-primary hover:text-primary-soft-foreground transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              </span>
            ))
          )}
        </div>

        {/* Input to add more */}
        <div className="flex gap-2 pt-1">
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={handleQueryKeyDown}
            placeholder="e.g. AI Engineer, Python Backend Developer (Press Enter)"
            className="flex-1 px-3.5 py-2.5 bg-muted border border-border-strong rounded-xl text-xs text-foreground focus:bg-card focus:ring-2 focus:ring-primary focus:border-primary"
          />
          <button
            type="button"
            disabled={!queryInput.trim()}
            onClick={handleAddQuery}
            className="px-4 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* MyCareersFuture Queries if enabled */}
        {settings.scraping_sources.includes("careers_future") && (
          <div className="pt-4 border-t border-border space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
                  MyCareersFuture Search Keywords
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Target search queries used specifically when scraping MyCareersFuture.
                </p>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-surface-raised text-foreground-secondary border border-border">
                {cfQueries.length} set
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1 min-h-[36px]">
              {cfQueries.map((q, idx) => (
                <span
                  key={`${q}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-danger-soft text-danger-soft-foreground border border-danger-border text-xs font-semibold"
                >
                  <Search className="w-3 h-3 text-danger" />
                  <span>{q}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCfQuery(idx)}
                    title="Remove"
                    className="hover:bg-danger/12 rounded p-0.5 text-danger hover:text-danger-soft-foreground transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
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
                placeholder="e.g. Full Stack Developer, Singapore (Press Enter)"
                className="flex-1 px-3.5 py-2.5 bg-muted border border-border-strong rounded-xl text-xs text-foreground focus:bg-card focus:ring-2 focus:ring-primary focus:border-primary"
              />
              <button
                type="button"
                disabled={!cfQueryInput.trim()}
                onClick={handleAddCfQuery}
                className="px-4 py-2.5 bg-danger hover:bg-danger/90 text-danger-foreground rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. LinkedIn Filters: Workplace Model & Employment Types */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-5">
        <div>
          <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
            LinkedIn Search Parameters
          </label>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure workplace environments and contract types to match your target job profile.
          </p>
        </div>

        {/* Workplace Model */}
        <div>
          <label className="block text-xs font-semibold text-foreground-secondary mb-2">
            Workplace Model (<code className="text-primary font-mono">f_WT</code>)
          </label>
          <div className="flex flex-wrap gap-2">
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
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-muted text-foreground-secondary border-border hover:bg-surface-raised"
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Employment Type */}
        <div>
          <label className="block text-xs font-semibold text-foreground-secondary mb-2">
            Employment Types (<code className="text-primary font-mono">f_JT</code>)
          </label>
          <div className="flex flex-wrap gap-2">
            {[
              { code: "F", label: "Full-Time" },
              { code: "C", label: "Contract" },
              { code: "P", label: "Part-Time" },
              { code: "I", label: "Internship" },
            ].map((item) => {
              const isSelected = activeJobTypes.includes(item.code);
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => toggleJobType(item.code)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-muted text-foreground-secondary border-border hover:bg-surface-raised"
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Relevance Strictness Preset */}
        <div className="pt-3 border-t border-border space-y-2.5">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <label className="block text-xs font-semibold text-foreground-secondary">
              Smart Pre-Filter Strictness
            </label>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Controls how strictly Phase 1 triage filters out unrelated titles before scraping full descriptions. Stops below daily cap rather than saving low-fit jobs.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "strict",
                  label: "Strict",
                  badge: "High Precision",
                  desc: "Only direct title, domain & seniority matches.",
                },
                {
                  id: "balanced",
                  label: "Balanced",
                  badge: "Recommended",
                  desc: "Drops off-target roles while keeping strong adjacent fits.",
                },
                {
                  id: "broad",
                  label: "Broad",
                  badge: "High Recall",
                  desc: "Wider discovery; drops clear mismatches & blacklists.",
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
                  className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                    isSelected
                      ? "bg-primary-soft/70 border-primary ring-1 ring-primary/20"
                      : "bg-muted/70 border-border hover:bg-surface-raised"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{opt.label}</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        isSelected
                          ? "bg-primary/12 text-primary-soft-foreground border-primary-border"
                          : "bg-card text-muted-foreground border-border"
                      }`}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* LinkedIn Sort Order */}
        <div className="pt-3 border-t border-border space-y-2">
          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="w-4 h-4 text-primary" />
            <label className="block text-xs font-semibold text-foreground-secondary">
              LinkedIn Search Sort Order
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "relevance", label: "Most Relevant (Recommended)" },
                { id: "recent", label: "Most Recent (Newest First)" },
              ] as { id: LinkedInSortBy; label: string }[]
            ).map((opt) => {
              const activeSort: LinkedInSortBy = settings.linkedin_sort_by || "relevance";
              const isSelected = activeSort === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange("linkedin_sort_by", opt.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-muted text-foreground-secondary border-border hover:bg-surface-raised"
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5. Master Baseline Resume Shortcut */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-blue-soft/70 via-card to-muted border border-blue-border shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue text-blue-foreground shadow-xs">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-soft-foreground">
              Master Baseline Resume Profile
            </h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Used by AI match scoring to evaluate newly scraped jobs and generate tailored resumes.
            </p>
          </div>
        </div>

        <Link
          href="/resume-studio"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-blue-soft-foreground bg-blue-soft border border-blue-border rounded-xl hover:bg-blue/12 transition shrink-0"
        >
          <span>Open Resume Studio</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
