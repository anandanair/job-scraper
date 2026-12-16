"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import {
  Sparkles,
  Flame,
  ShieldAlert,
  Heart,
  X,
  Check,
  CheckCircle2,
  Wand2,
  Loader2,
  HeartPulse,
  Laptop,
  GraduationCap,
  Baby,
  Activity,
  Clock,
  Palmtree,
  Coffee,
  Calendar,
  Coins,
  TrendingUp,
  PiggyBank,
  Globe,
  Users,
  Shield,
  Layers,
  Zap,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { AppSettings, DreamJobProfile, JobSearchMode } from "@/types";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

interface DreamJobSettingsProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

const SENIORITY_OPTIONS = [
  { id: "junior", label: "Junior (1–2 yrs)" },
  { id: "mid", label: "Mid-level (3–5 yrs)" },
  { id: "senior", label: "Senior (5–8 yrs)" },
  { id: "lead", label: "Staff / Lead (8+ yrs)" },
  { id: "manager", label: "Engineering manager" },
];

const WORKPLACE_OPTIONS = [
  { id: "remote", label: "Remote" },
  { id: "hybrid", label: "Hybrid" },
  { id: "onsite", label: "On-site" },
];

export interface CultureBenefitItem {
  id: string;
  category: "Benefits & perks" | "Time off & balance" | "Pay & equity" | "Work culture";
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CULTURE_AND_BENEFITS_OPTIONS: CultureBenefitItem[] = [
  {
    id: "health_family",
    category: "Benefits & perks",
    label: "Healthcare & family coverage",
    description: "Medical, dental, vision, mental health, and dependent coverage.",
    icon: HeartPulse,
  },
  {
    id: "home_office_perks",
    category: "Benefits & perks",
    label: "Home office & laptop stipend",
    description: "Equipment budget, monitors, ergonomic chair, and internet stipend.",
    icon: Laptop,
  },
  {
    id: "learning_stipend",
    category: "Benefits & perks",
    label: "Learning & conference budget",
    description: "Annual allowance for courses, books, and conferences.",
    icon: GraduationCap,
  },
  {
    id: "parental_leave",
    category: "Benefits & perks",
    label: "Paid parental leave",
    description: "16+ weeks paid parental leave and flexible return-to-work.",
    icon: Baby,
  },
  {
    id: "wellness_gym",
    category: "Benefits & perks",
    label: "Wellness & commuter passes",
    description: "Gym or fitness stipend, wellness apps, or transit passes.",
    icon: Activity,
  },
  {
    id: "wlb",
    category: "Time off & balance",
    label: "Protected work-life balance",
    description: "Respect for evenings and weekends, minimal after-hours pings.",
    icon: Clock,
  },
  {
    id: "generous_pto",
    category: "Time off & balance",
    label: "Generous or unlimited PTO",
    description: "25+ days leave, company shutdown weeks, or recharge days.",
    icon: Palmtree,
  },
  {
    id: "four_day_week",
    category: "Time off & balance",
    label: "4-day week / flexible hours",
    description: "Compressed work week or flexible daily schedule.",
    icon: Coffee,
  },
  {
    id: "sabbatical",
    category: "Time off & balance",
    label: "Paid sabbaticals",
    description: "Extended paid break after tenure milestones.",
    icon: Calendar,
  },
  {
    id: "equity",
    category: "Pay & equity",
    label: "Equity / stock grants",
    description: "Public RSUs, startup options, or employee stock purchase plans.",
    icon: Coins,
  },
  {
    id: "performance_bonus",
    category: "Pay & equity",
    label: "Annual performance bonus",
    description: "Clear cash bonus structure tied to individual and company goals.",
    icon: TrendingUp,
  },
  {
    id: "retirement_match",
    category: "Pay & equity",
    label: "Retirement / pension match",
    description: "401(k), CPF voluntary top-up, or employer pension matching.",
    icon: PiggyBank,
  },
  {
    id: "autonomy",
    category: "Work culture",
    label: "Async-first & fewer meetings",
    description: "Written decisions, protected focus time, and light meeting calendars.",
    icon: Shield,
  },
  {
    id: "ai_rd",
    category: "Work culture",
    label: "Modern AI & strong tooling",
    description: "Access to modern AI tools, compute budgets, and R&D freedom.",
    icon: Sparkles,
  },
  {
    id: "mentorship",
    category: "Work culture",
    label: "Strong mentorship & career paths",
    description: "Thoughtful code reviews, clear leveling, and senior peers.",
    icon: Users,
  },
  {
    id: "global_mobility",
    category: "Work culture",
    label: "Work from anywhere / relocation",
    description: "Remote travel weeks, visa sponsorship, or transfer options.",
    icon: Globe,
  },
  {
    id: "transparency",
    category: "Work culture",
    label: "Transparent leadership",
    description: "Open goals, blameless postmortems, and clear pay bands.",
    icon: Layers,
  },
];

const CATEGORIES: CultureBenefitItem["category"][] = [
  "Benefits & perks",
  "Time off & balance",
  "Pay & equity",
  "Work culture",
];

export const WORLD_CURRENCIES = [
  { code: "SGD", label: "SGD (S$)" },
  { code: "USD", label: "USD ($)" },
  { code: "EUR", label: "EUR (€)" },
  { code: "GBP", label: "GBP (£)" },
  { code: "INR", label: "INR (₹)" },
  { code: "AUD", label: "AUD (A$)" },
  { code: "CAD", label: "CAD (C$)" },
  { code: "JPY", label: "JPY (¥)" },
  { code: "CHF", label: "CHF" },
  { code: "HKD", label: "HKD (HK$)" },
  { code: "NZD", label: "NZD (NZ$)" },
  { code: "AED", label: "AED" },
  { code: "MYR", label: "MYR (RM)" },
  { code: "CNY", label: "CNY (¥)" },
  { code: "BRL", label: "BRL (R$)" },
  { code: "DKK", label: "DKK (kr)" },
  { code: "IDR", label: "IDR (Rp)" },
  { code: "ILS", label: "ILS (₪)" },
  { code: "KRW", label: "KRW (₩)" },
  { code: "MXN", label: "MXN" },
  { code: "NOK", label: "NOK (kr)" },
  { code: "PHP", label: "PHP (₱)" },
  { code: "PLN", label: "PLN (zł)" },
  { code: "QAR", label: "QAR" },
  { code: "SAR", label: "SAR" },
  { code: "SEK", label: "SEK (kr)" },
  { code: "THB", label: "THB (฿)" },
  { code: "TRY", label: "TRY (₺)" },
  { code: "TWD", label: "TWD (NT$)" },
  { code: "VND", label: "VND (₫)" },
  { code: "ZAR", label: "ZAR (R)" },
];

const DEFAULT_DREAM_PROFILE: DreamJobProfile = {
  target_titles: [],
  target_seniorities: ["mid", "senior"],
  workplace_models: ["remote", "hybrid"],
  salary_floor_min: null,
  salary_floor_currency: "SGD",
  salary_floor_period: "month",
  favorite_tech_stack: ["TypeScript", "React", "Next.js"],
  dealbreaker_tech_stack: ["PHP", "WordPress", "jQuery"],
  culture_priorities: ["wlb", "autonomy", "learning_stipend", "health_family"],
  target_ats_companies: [],
};

export function DreamJobSettings({ settings, onChange }: DreamJobSettingsProps) {
  const currentMode: JobSearchMode = settings.job_search_mode || "get_hired_fast";
  const [showDormantChecklist, setShowDormantChecklist] = useState(false);
  const [techLoveInput, setTechLoveInput] = useState("");
  const [techHateInput, setTechHateInput] = useState("");
  const [isPopulating, setIsPopulating] = useState(false);

  const rawProfile = (settings.dream_job_profile || {}) as Partial<DreamJobProfile>;
  const profile: DreamJobProfile = {
    ...DEFAULT_DREAM_PROFILE,
    ...rawProfile,
    target_titles: Array.isArray(rawProfile.target_titles)
      ? rawProfile.target_titles
      : DEFAULT_DREAM_PROFILE.target_titles,
    target_seniorities: Array.isArray(rawProfile.target_seniorities)
      ? rawProfile.target_seniorities
      : DEFAULT_DREAM_PROFILE.target_seniorities,
    workplace_models: Array.isArray(rawProfile.workplace_models)
      ? rawProfile.workplace_models
      : DEFAULT_DREAM_PROFILE.workplace_models,
    salary_floor_currency:
      rawProfile.salary_floor_currency || DEFAULT_DREAM_PROFILE.salary_floor_currency,
    salary_floor_period:
      rawProfile.salary_floor_period || DEFAULT_DREAM_PROFILE.salary_floor_period,
    favorite_tech_stack: Array.isArray(rawProfile.favorite_tech_stack)
      ? rawProfile.favorite_tech_stack
      : DEFAULT_DREAM_PROFILE.favorite_tech_stack,
    dealbreaker_tech_stack: Array.isArray(rawProfile.dealbreaker_tech_stack)
      ? rawProfile.dealbreaker_tech_stack
      : DEFAULT_DREAM_PROFILE.dealbreaker_tech_stack,
    culture_priorities: Array.isArray(rawProfile.culture_priorities)
      ? rawProfile.culture_priorities
      : DEFAULT_DREAM_PROFILE.culture_priorities,
    target_ats_companies: Array.isArray(rawProfile.target_ats_companies)
      ? rawProfile.target_ats_companies
      : DEFAULT_DREAM_PROFILE.target_ats_companies,
  };

  const updateProfile = (updates: Partial<DreamJobProfile>) => {
    onChange("dream_job_profile", {
      ...profile,
      ...updates,
    });
  };

  const handleAutoPopulateFromResume = async () => {
    setIsPopulating(true);
    try {
      const res = await fetch("/api/base-resume");
      if (!res.ok) throw new Error("Failed to load your master resume.");
      const resume = await res.json();
      if (!resume || !resume.name || resume.name === "NA") {
        throw new Error("No master resume found yet. Add one in Resume Studio first.");
      }

      const rawSkills: string[] = Array.isArray(resume.skills) ? resume.skills : [];
      const cleanedSkills = rawSkills.map((s) => s.trim()).filter(Boolean).slice(0, 15);
      const mergedTech = Array.from(
        new Set([...(profile.favorite_tech_stack || []), ...cleanedSkills])
      );

      const experiences = Array.isArray(resume.experience) ? resume.experience : [];
      const detectedSeniorities = new Set<string>();
      let hasLeadTitle = false;
      let hasSeniorTitle = false;
      let hasManagerTitle = false;

      for (const exp of experiences) {
        const titleLower = (exp.job_title || "").toLowerCase();
        if (
          titleLower.includes("lead") ||
          titleLower.includes("principal") ||
          titleLower.includes("staff") ||
          titleLower.includes("architect")
        ) {
          hasLeadTitle = true;
        }
        if (
          titleLower.includes("senior") ||
          titleLower.includes("sr.") ||
          titleLower.includes("sr ") ||
          titleLower.includes("iii") ||
          titleLower.includes("iv")
        ) {
          hasSeniorTitle = true;
        }
        if (
          titleLower.includes("manager") ||
          titleLower.includes("head") ||
          titleLower.includes("director")
        ) {
          hasManagerTitle = true;
        }
      }

      if (hasLeadTitle) {
        detectedSeniorities.add("senior");
        detectedSeniorities.add("lead");
      } else if (hasSeniorTitle || experiences.length >= 3) {
        detectedSeniorities.add("mid");
        detectedSeniorities.add("senior");
      } else if (experiences.length >= 1) {
        detectedSeniorities.add("junior");
        detectedSeniorities.add("mid");
      } else {
        detectedSeniorities.add("mid");
        detectedSeniorities.add("senior");
      }

      if (hasManagerTitle) detectedSeniorities.add("manager");

      const updatedSeniorities = Array.from(detectedSeniorities);

      updateProfile({
        favorite_tech_stack: mergedTech.length > 0 ? mergedTech : profile.favorite_tech_stack,
        target_seniorities:
          updatedSeniorities.length > 0 ? updatedSeniorities : profile.target_seniorities,
      });

      toast.success(
        `Added ${cleanedSkills.length} skills and experience level from "${resume.name}".`
      );
    } catch (err: any) {
      toast.error(err.message || "Could not read your master resume.");
    } finally {
      setIsPopulating(false);
    }
  };

  const handleAddLoveTech = () => {
    const trimmed = techLoveInput.trim();
    const current = profile.favorite_tech_stack || [];
    if (trimmed && !current.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      updateProfile({ favorite_tech_stack: [...current, trimmed] });
      setTechLoveInput("");
    }
  };

  const handleRemoveLoveTech = (tech: string) => {
    updateProfile({
      favorite_tech_stack: (profile.favorite_tech_stack || []).filter((t) => t !== tech),
    });
  };

  const handleAddHateTech = () => {
    const trimmed = techHateInput.trim();
    const current = profile.dealbreaker_tech_stack || [];
    if (trimmed && !current.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      updateProfile({ dealbreaker_tech_stack: [...current, trimmed] });
      setTechHateInput("");
    }
  };

  const handleRemoveHateTech = (tech: string) => {
    updateProfile({
      dealbreaker_tech_stack: (profile.dealbreaker_tech_stack || []).filter((t) => t !== tech),
    });
  };

  const toggleSeniority = (id: string) => {
    const current = profile.target_seniorities || [];
    updateProfile({
      target_seniorities: current.includes(id)
        ? current.filter((s) => s !== id)
        : [...current, id],
    });
  };

  const toggleWorkplace = (id: string) => {
    const current = profile.workplace_models || [];
    updateProfile({
      workplace_models: current.includes(id)
        ? current.filter((m) => m !== id)
        : [...current, id],
    });
  };

  const toggleCulture = (id: string) => {
    const current = profile.culture_priorities || [];
    updateProfile({
      culture_priorities: current.includes(id)
        ? current.filter((c) => c !== id)
        : [...current, id],
    });
  };

  const salaryNum = profile.salary_floor_min ? Number(profile.salary_floor_min) : null;
  const isMonthly = profile.salary_floor_period !== "year";
  const selectedCultureCount = (profile.culture_priorities || []).length;
  const showChecklist = currentMode === "dream_hunter" || showDormantChecklist;

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Match criteria"
        description="Choose how JobTrack scores each role and what matters most in your next job."
      />

      {/* 1. Search Mode */}
      <SettingsCard className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Scoring mode</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Decide whether to prioritize getting callbacks fast or filter strictly for dream roles.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChange("job_search_mode", "get_hired_fast")}
            aria-pressed={currentMode === "get_hired_fast"}
            className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
              currentMode === "get_hired_fast"
                ? "border-success bg-success-soft/45 ring-1 ring-success/25"
                : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`rounded-lg p-2 ${
                    currentMode === "get_hired_fast"
                      ? "bg-success text-success-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Zap className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Get Hired Fast</p>
                  <p className="text-xs text-success-soft-foreground font-medium">
                    Recommended &middot; More callbacks
                  </p>
                </div>
              </div>
              {currentMode === "get_hired_fast" && (
                <CheckCircle2 className="size-4 text-success shrink-0" />
              )}
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground leading-relaxed">
              Scores jobs purely on how well your resume qualifies. Never penalizes listings for missing perks or hidden salary ranges.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChange("job_search_mode", "dream_hunter")}
            aria-pressed={currentMode === "dream_hunter"}
            className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
              currentMode === "dream_hunter"
                ? "border-primary bg-primary-soft/45 ring-1 ring-primary/25"
                : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`rounded-lg p-2 ${
                    currentMode === "dream_hunter"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Flame className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Dream Hunter</p>
                  <p className="text-xs text-primary-soft-foreground font-medium">
                    Selective &middot; Strict filters
                  </p>
                </div>
              </div>
              {currentMode === "dream_hunter" && (
                <CheckCircle2 className="size-4 text-primary shrink-0" />
              )}
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground leading-relaxed">
              Combines resume fit with your dream checklist below (minimum pay, work style, preferred stack, and company culture).
            </p>
          </button>
        </div>
      </SettingsCard>

      {/* Dormant notice in Get Hired Fast mode */}
      {currentMode === "get_hired_fast" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border bg-muted/50 px-5 py-3.5">
          <div>
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              Dream checklist is paused
            </p>
            <p className="text-xs text-muted-foreground">
              Your preferences below stay saved and apply automatically if you switch to Dream Hunter.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDormantChecklist((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary hover:bg-muted transition-colors cursor-pointer self-start sm:self-auto"
          >
            <span>{showDormantChecklist ? "Hide checklist" : "Edit saved checklist"}</span>
            {showDormantChecklist ? (
              <ChevronUp className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </button>
        </div>
      )}

      {/* 2. Dream Checklist */}
      {showChecklist && (
        <div className="space-y-5">
          {/* Checklist action bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div>
              <h3 className="text-base font-bold text-foreground">
                {currentMode === "get_hired_fast"
                  ? "Saved dream checklist"
                  : "Your ideal role"}
              </h3>
              <p className="text-xs text-muted-foreground">
                Used to score Dream Hunter matches and filter out dealbreakers.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAutoPopulateFromResume}
              disabled={isPopulating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
            >
              {isPopulating ? (
                <Loader2 className="size-3.5 animate-spin text-primary" />
              ) : (
                <Wand2 className="size-3.5 text-primary" />
              )}
              <span>Auto-fill from resume</span>
            </button>
          </div>

          {/* Row 1: Seniority & Work Style (7 cols) + Minimum Pay (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <SettingsCard className="lg:col-span-7 space-y-5">
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">Experience level</h4>
                <div className="flex flex-wrap gap-2">
                  {SENIORITY_OPTIONS.map((opt) => {
                    const isSelected = (profile.target_seniorities || []).includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleSeniority(opt.id)}
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? "border-primary bg-primary-soft text-primary-soft-foreground"
                            : "border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        {isSelected && <Check className="size-3.5 text-primary" />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-border pt-4 space-y-2.5">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">
                    Preferred work style
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Used to score matches — separate from job board search filters.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {WORKPLACE_OPTIONS.map((opt) => {
                    const isSelected = (profile.workplace_models || []).includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleWorkplace(opt.id)}
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? "border-primary bg-primary-soft text-primary-soft-foreground"
                            : "border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        {isSelected && <Check className="size-3.5 text-primary" />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </SettingsCard>

            <SettingsCard className="lg:col-span-5 space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-foreground">Minimum base pay</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Roles with listed pay below this floor are flagged. Undisclosed pay is never penalized.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Currency
                  </label>
                  <select
                    value={profile.salary_floor_currency || "SGD"}
                    onChange={(e) => updateProfile({ salary_floor_currency: e.target.value })}
                    className="w-full rounded-xl border border-input bg-muted/50 px-2.5 py-2 text-xs font-semibold text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    {WORLD_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Amount
                  </label>
                  <input
                    type="number"
                    placeholder={isMonthly ? "10000" : "120000"}
                    value={profile.salary_floor_min ?? ""}
                    onChange={(e) =>
                      updateProfile({
                        salary_floor_min: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full rounded-xl border border-input bg-muted/50 px-2.5 py-2 text-xs font-semibold text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Period
                  </label>
                  <select
                    value={profile.salary_floor_period || "month"}
                    onChange={(e) =>
                      updateProfile({
                        salary_floor_period: e.target.value as "month" | "year",
                      })
                    }
                    className="w-full rounded-xl border border-input bg-muted/50 px-2.5 py-2 text-xs font-semibold text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="month">Monthly</option>
                    <option value="year">Yearly</option>
                  </select>
                </div>
              </div>

              {salaryNum && salaryNum > 0 ? (
                <div className="rounded-xl border border-success-border bg-success-soft/60 px-3 py-2 text-xs text-success-soft-foreground flex items-center justify-between tabular-nums">
                  <span className="font-medium">
                    {profile.salary_floor_currency} {salaryNum.toLocaleString()} /{" "}
                    {isMonthly ? "mo" : "yr"}
                  </span>
                  <span>
                    &approx; {profile.salary_floor_currency}{" "}
                    {isMonthly
                      ? `${(salaryNum * 12).toLocaleString()} / yr`
                      : `${Math.round(salaryNum / 12).toLocaleString()} / mo`}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-subtle-foreground pt-1">
                  Leave blank to skip salary filtering.
                </p>
              )}
            </SettingsCard>
          </div>

          {/* Row 2: Skills you want vs Skills to avoid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <SettingsCard className="space-y-3">
              <div className="flex items-center gap-2">
                <Heart className="size-4 text-success" />
                <h4 className="text-sm font-semibold text-foreground">Skills you want</h4>
              </div>
              <p className="text-xs text-muted-foreground">
                Roles using these tools or skills get a higher match score.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. TypeScript, React, Go"
                  value={techLoveInput}
                  onChange={(e) => setTechLoveInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLoveTech();
                    }
                  }}
                  className="flex-1 rounded-xl border border-input bg-muted/50 px-3 py-2 text-xs text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={handleAddLoveTech}
                  disabled={!techLoveInput.trim()}
                  className="rounded-xl bg-success px-3.5 py-2 text-xs font-semibold text-success-foreground hover:bg-success/90 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Add
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {(profile.favorite_tech_stack || []).map((tech) => (
                  <span
                    key={tech}
                    className="inline-flex items-center gap-1 rounded-lg border border-success-border bg-success-soft px-2.5 py-1 text-xs font-medium text-success-soft-foreground"
                  >
                    <span>{tech}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveLoveTech(tech)}
                      aria-label={`Remove ${tech}`}
                      className="rounded p-0.5 hover:bg-success/15 transition-colors cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {(profile.favorite_tech_stack || []).length === 0 && (
                  <span className="text-xs text-subtle-foreground italic">
                    None added yet.
                  </span>
                )}
              </div>
            </SettingsCard>

            <SettingsCard className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-danger" />
                <h4 className="text-sm font-semibold text-foreground">Skills to avoid</h4>
              </div>
              <p className="text-xs text-muted-foreground">
                Roles centered around these tools are flagged as dealbreakers.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. PHP, WordPress, COBOL"
                  value={techHateInput}
                  onChange={(e) => setTechHateInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddHateTech();
                    }
                  }}
                  className="flex-1 rounded-xl border border-input bg-muted/50 px-3 py-2 text-xs text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={handleAddHateTech}
                  disabled={!techHateInput.trim()}
                  className="rounded-xl bg-danger px-3.5 py-2 text-xs font-semibold text-danger-foreground hover:bg-danger/90 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Add
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {(profile.dealbreaker_tech_stack || []).map((tech) => (
                  <span
                    key={tech}
                    className="inline-flex items-center gap-1 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger-soft-foreground"
                  >
                    <span>{tech}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveHateTech(tech)}
                      aria-label={`Remove ${tech}`}
                      className="rounded p-0.5 hover:bg-danger/15 transition-colors cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {(profile.dealbreaker_tech_stack || []).length === 0 && (
                  <span className="text-xs text-subtle-foreground italic">
                    None added yet.
                  </span>
                )}
              </div>
            </SettingsCard>
          </div>

          {/* Row 3: Compact Culture & Benefits */}
          <SettingsCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-foreground">
                  Culture &amp; benefits
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pick the perks and workplace values you care about. Hover any option for details.
                </p>
              </div>
              <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground-secondary">
                {selectedCultureCount} selected
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
              {CATEGORIES.map((category) => {
                const items = CULTURE_AND_BENEFITS_OPTIONS.filter(
                  (opt) => opt.category === category
                );
                return (
                  <div key={category} className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">{category}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((opt) => {
                        const isSelected = (profile.culture_priorities || []).includes(opt.id);
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleCulture(opt.id)}
                            title={opt.description}
                            aria-pressed={isSelected}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? "border-primary bg-primary-soft text-primary-soft-foreground font-semibold"
                                : "border-border bg-muted/40 text-foreground-secondary hover:bg-muted hover:text-foreground"
                            }`}
                          >
                            <Icon
                              className={`size-3.5 shrink-0 ${
                                isSelected ? "text-primary" : "text-muted-foreground"
                              }`}
                            />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </SettingsCard>
        </div>
      )}
    </div>
  );
}
