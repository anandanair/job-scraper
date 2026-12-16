"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import {
  Target,
  Zap,
  Flame,
  CheckCircle2,
  Check,
  ArrowRight,
  ArrowLeft,
  Loader2,
  DollarSign,
  Laptop,
  Plus,
  X,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { AppSettings, DreamJobProfile, JobSearchMode } from "@/types";

interface Step4SearchStrategyProps {
  initialSettings?: AppSettings | null;
  onBack: () => void;
  onNextStep: () => void;
}

const SENIORITY_OPTIONS = [
  { id: "junior", label: "Junior / Entry (1-2 yrs)" },
  { id: "mid", label: "Mid-Level (3-5 yrs)" },
  { id: "senior", label: "Senior Engineer (5-8 yrs)" },
  { id: "lead", label: "Staff / Principal / Lead (8+ yrs)" },
  { id: "manager", label: "Engineering Management" },
];

const WORKPLACE_OPTIONS = [
  { id: "remote", label: "100% Remote (Worldwide / Regional)" },
  { id: "hybrid", label: "Hybrid (1-2 days office)" },
  { id: "onsite", label: "On-Site" },
];

const CURRENCIES = [
  { code: "SGD", label: "SGD - Singapore Dollar (S$)" },
  { code: "USD", label: "USD - US Dollar ($)" },
  { code: "EUR", label: "EUR - Euro (€)" },
  { code: "GBP", label: "GBP - British Pound (£)" },
  { code: "CAD", label: "CAD - Canadian Dollar (C$)" },
  { code: "AUD", label: "AUD - Australian Dollar (A$)" },
  { code: "INR", label: "INR - Indian Rupee (₹)" },
  { code: "MYR", label: "MYR - Malaysian Ringgit (RM)" },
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

export function Step4SearchStrategy({
  initialSettings,
  onBack,
  onNextStep,
}: Step4SearchStrategyProps) {
  const [mode, setMode] = useState<JobSearchMode>(
    initialSettings?.job_search_mode || "get_hired_fast"
  );
  const [isSaving, setIsSaving] = useState(false);

  // Dream Job Profile State
  const rawProfile = (initialSettings?.dream_job_profile || {}) as Partial<DreamJobProfile>;
  const [profile, setProfile] = useState<DreamJobProfile>({
    ...DEFAULT_DREAM_PROFILE,
    ...rawProfile,
    target_titles: Array.isArray(rawProfile.target_titles) ? rawProfile.target_titles : DEFAULT_DREAM_PROFILE.target_titles,
    target_seniorities: Array.isArray(rawProfile.target_seniorities) ? rawProfile.target_seniorities : DEFAULT_DREAM_PROFILE.target_seniorities,
    workplace_models: Array.isArray(rawProfile.workplace_models) ? rawProfile.workplace_models : DEFAULT_DREAM_PROFILE.workplace_models,
    favorite_tech_stack: Array.isArray(rawProfile.favorite_tech_stack) ? rawProfile.favorite_tech_stack : DEFAULT_DREAM_PROFILE.favorite_tech_stack,
    dealbreaker_tech_stack: Array.isArray(rawProfile.dealbreaker_tech_stack) ? rawProfile.dealbreaker_tech_stack : DEFAULT_DREAM_PROFILE.dealbreaker_tech_stack,
  });

  // Tag inputs for Dream Hunter mode
  const [techLoveInput, setTechLoveInput] = useState("");
  const [techHateInput, setTechHateInput] = useState("");

  const handleAddLoveTech = () => {
    const trimmed = techLoveInput.trim();
    if (trimmed && !profile.favorite_tech_stack.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setProfile((p) => ({ ...p, favorite_tech_stack: [...p.favorite_tech_stack, trimmed] }));
      setTechLoveInput("");
    }
  };

  const handleRemoveLoveTech = (tech: string) => {
    setProfile((p) => ({
      ...p,
      favorite_tech_stack: p.favorite_tech_stack.filter((t) => t !== tech),
    }));
  };

  const handleAddHateTech = () => {
    const trimmed = techHateInput.trim();
    if (trimmed && !profile.dealbreaker_tech_stack.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setProfile((p) => ({ ...p, dealbreaker_tech_stack: [...p.dealbreaker_tech_stack, trimmed] }));
      setTechHateInput("");
    }
  };

  const handleRemoveHateTech = (tech: string) => {
    setProfile((p) => ({
      ...p,
      dealbreaker_tech_stack: p.dealbreaker_tech_stack.filter((t) => t !== tech),
    }));
  };

  const toggleSeniority = (id: string) => {
    const current = profile.target_seniorities || [];
    const next = current.includes(id)
      ? current.filter((s) => s !== id)
      : [...current, id];
    setProfile((p) => ({ ...p, target_seniorities: next }));
  };

  const toggleWorkplace = (id: string) => {
    const current = profile.workplace_models || [];
    const next = current.includes(id)
      ? current.filter((m) => m !== id)
      : [...current, id];
    setProfile((p) => ({ ...p, workplace_models: next }));
  };

  const handleContinue = async () => {
    setIsSaving(true);
    try {
      const payload: Partial<AppSettings> = {
        job_search_mode: mode,
      };

      if (mode === "dream_hunter") {
        payload.dream_job_profile = profile;
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Failed to save search strategy.");
      }

      onNextStep();
    } catch (err: any) {
      console.error("Error saving search strategy:", err);
      toast.error(err.message || "Failed to save settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-gradient-to-r from-primary-soft/80 via-card to-purple-soft/50 border border-primary-border rounded-2xl shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-soft/70 text-primary-soft-foreground text-[11px] font-bold uppercase tracking-wider mb-1">
            <Target className="w-3.5 h-3.5 text-primary" />
            Step 4: Search Strategy &amp; Objective
          </div>
          <h2 className="text-base font-bold text-foreground tracking-tight">
            Choose Your Primary Job Search Objective
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
            Configure how JobTrack evaluates opportunities and tailors resumes based on your current career situation. You can change this at any time in Settings.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 border border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            onClick={handleContinue}
            disabled={isSaving}
            className="px-5 py-2.5 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-bold rounded-xl text-xs shadow-md shadow-primary/20 transition flex items-center gap-1.5"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <span>Continue to Resume Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>


      {/* Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Card 1: Get Hired Fast */}
        <div
          onClick={() => setMode("get_hired_fast")}
          className={`cursor-pointer rounded-2xl p-5 border-2 transition-all relative ${
            mode === "get_hired_fast"
              ? "border-success bg-success-soft/50 shadow-md ring-4 ring-success-border"
              : "border-border hover:border-border-strong bg-card"
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className={`p-2.5 rounded-xl ${
                  mode === "get_hired_fast"
                    ? "bg-success text-success-foreground"
                    : "bg-surface-raised text-muted-foreground"
                }`}
              >
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Get Hired Fast</h3>
                <span className="text-[11px] font-bold text-success-soft-foreground uppercase tracking-wider">
                  Recommended &bull; Maximize Callbacks
                </span>
              </div>
            </div>
            {mode === "get_hired_fast" && (
              <CheckCircle2 className="w-6 h-6 text-success shrink-0" />
            )}
          </div>

          <p className="text-xs text-muted-foreground mt-3.5 leading-relaxed">
            <strong>100% Qualification &amp; ATS Match.</strong> Evaluates postings purely against your resume skills and experience. Never penalizes or hides opportunities for missing perks, vague compensation, or strict filters.
          </p>

          <ul className="mt-4 space-y-2 text-xs text-muted-foreground border-t border-border pt-3">
            <li className="flex items-center gap-2 text-success-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-success shrink-0" />
              <span>Auto-tailors resumes for any match &ge; 60% ATS fit</span>
            </li>
            <li className="flex items-center gap-2 text-success-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-success shrink-0" />
              <span>Faster AI scoring with zero unnecessary prompt overhead</span>
            </li>
            <li className="flex items-center gap-2 text-success-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-success shrink-0" />
              <span>Instant setup &mdash; zero extra fields required</span>
            </li>
          </ul>
        </div>

        {/* Card 2: Dream Hunter */}
        <div
          onClick={() => setMode("dream_hunter")}
          className={`cursor-pointer rounded-2xl p-5 border-2 transition-all relative ${
            mode === "dream_hunter"
              ? "border-primary bg-primary-soft/50 shadow-md ring-4 ring-primary-border"
              : "border-border hover:border-border-strong bg-card"
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className={`p-2.5 rounded-xl ${
                  mode === "dream_hunter"
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-raised text-muted-foreground"
                }`}
              >
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Dream Hunter</h3>
                <span className="text-[11px] font-bold text-primary-soft-foreground uppercase tracking-wider">
                  Selective &bull; Strict Dream Gating
                </span>
              </div>
            </div>
            {mode === "dream_hunter" && (
              <CheckCircle2 className="w-6 h-6 text-primary shrink-0" />
            )}
          </div>

          <p className="text-xs text-muted-foreground mt-3.5 leading-relaxed">
            <strong>Dual Evaluation (ATS + Dream Checklist).</strong> Enforces strict salary floors, remote/hybrid preferences, favorite technologies, and company dealbreakers.
          </p>

          <ul className="mt-4 space-y-2 text-xs text-muted-foreground border-t border-border pt-3">
            <li className="flex items-center gap-2 text-primary-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Overall score combines ATS match &amp; dream alignment (50/50)</span>
            </li>
            <li className="flex items-center gap-2 text-primary-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Auto-tailoring gated by both qualification and dream score</span>
            </li>
            <li className="flex items-center gap-2 text-primary-soft-foreground font-medium">
              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Ideal for employed candidates holding out for high-tier offers</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Dynamic Section based on mode */}
      {mode === "get_hired_fast" ? (
        <div className="bg-success-soft/60 border border-success-border rounded-2xl p-5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-success/12 text-success-soft-foreground flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-success-soft-foreground">
              Ready to Proceed to Resume Studio
            </h4>
            <p className="text-xs text-success-soft-foreground mt-0.5 leading-relaxed">
              You have chosen <strong>Get Hired Fast</strong>. Click <strong>&quot;Continue to Resume Studio&quot;</strong> above to review your parsed master profile and calibrate your preferred ATS typesetting style.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-5 bg-card border border-border rounded-2xl p-6 shadow-xs">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Flame className="w-4 h-4 text-warning" />
              Dream Job Checklist Configuration (Optional)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set your target preferences below. All fields are optional and can be refined later in Settings.
            </p>
          </div>

          {/* Workplace Preference */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground-secondary flex items-center gap-1.5">
              <Laptop className="w-3.5 h-3.5 text-muted-foreground" />
              Workplace Model
            </label>
            <div className="flex flex-wrap gap-2">
              {WORKPLACE_OPTIONS.map((opt) => {
                const isSelected = profile.workplace_models.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleWorkplace(opt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-muted text-foreground-secondary border-border hover:bg-surface-raised"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seniority */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground-secondary flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
              Seniority Levels
            </label>
            <div className="flex flex-wrap gap-2">
              {SENIORITY_OPTIONS.map((opt) => {
                const isSelected = profile.target_seniorities.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleSeniority(opt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-muted text-foreground-secondary border-border hover:bg-surface-raised"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Salary Floor */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-foreground-secondary flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-muted-foreground" />
              Target Compensation Floor
            </label>
            <div className="flex flex-wrap items-center gap-2 max-w-lg">
              <select
                value={profile.salary_floor_currency || "SGD"}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, salary_floor_currency: e.target.value }))
                }
                className="px-3 py-2 text-xs border border-border-strong rounded-xl bg-card focus:ring-2 focus:ring-primary focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>

              <input
                type="number"
                value={profile.salary_floor_min || ""}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    salary_floor_min: e.target.value ? Number(e.target.value) : null,
                  }))
                }
                placeholder="e.g. 10000"
                className="w-36 px-3 py-2 text-xs border border-border-strong rounded-xl focus:ring-2 focus:ring-primary focus:outline-none"
              />

              <select
                value={profile.salary_floor_period || "month"}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    salary_floor_period: e.target.value as "month" | "year",
                  }))
                }
                className="px-3 py-2 text-xs border border-border-strong rounded-xl bg-card focus:ring-2 focus:ring-primary focus:outline-none"
              >
                <option value="month">per month</option>
                <option value="year">per year</option>
              </select>
            </div>
          </div>

          {/* Favorite & Dealbreaker Tech Stack */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {/* Tech Love */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-success-soft-foreground flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-success" />
                Favorite Tech Stack
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={techLoveInput}
                  onChange={(e) => setTechLoveInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLoveTech();
                    }
                  }}
                  placeholder="e.g. Next.js, Rust"
                  className="flex-1 px-3 py-2 text-xs border border-success-border rounded-xl focus:ring-2 focus:ring-success focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddLoveTech}
                  className="px-3 py-2 bg-success text-success-foreground rounded-xl text-xs font-semibold hover:bg-success/90 transition"
                >
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {profile.favorite_tech_stack.map((tech) => (
                  <span
                    key={tech}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-success-soft text-success-soft-foreground border border-success-border text-xs font-medium"
                  >
                    {tech}
                    <button
                      type="button"
                      onClick={() => handleRemoveLoveTech(tech)}
                      className="hover:text-success-soft-foreground"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Tech Dealbreakers */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-danger-soft-foreground flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                Dealbreaker Tech Stack
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={techHateInput}
                  onChange={(e) => setTechHateInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddHateTech();
                    }
                  }}
                  placeholder="e.g. PHP, WordPress"
                  className="flex-1 px-3 py-2 text-xs border border-danger-border rounded-xl focus:ring-2 focus:ring-danger focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddHateTech}
                  className="px-3 py-2 bg-danger text-danger-foreground rounded-xl text-xs font-semibold hover:bg-danger/90 transition"
                >
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {profile.dealbreaker_tech_stack.map((tech) => (
                  <span
                    key={tech}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-danger-soft text-danger-soft-foreground border border-danger-border text-xs font-medium"
                  >
                    {tech}
                    <button
                      type="button"
                      onClick={() => handleRemoveHateTech(tech)}
                      className="hover:text-danger-soft-foreground"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}