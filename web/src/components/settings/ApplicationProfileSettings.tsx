"use client";

import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  Globe,
  Plus,
  Trash2,
  Clock,
  DollarSign,
  BookOpen,
  AlertTriangle,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import {
  AnswerBankEntry,
  AppSettings,
  CandidateApplicationProfile,
  EeoDisclosurePolicy,
  SalaryDisclosurePolicy,
  WorkAuthorizationRule,
} from "@/types";

interface ApplicationProfileSettingsProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

const DEFAULT_APPLICATION_PROFILE: CandidateApplicationProfile = {
  work_authorizations: [],
  notice_period: "",
  earliest_start_date: "",
  willing_to_relocate: null,
  salary_disclosure_policy: "ask_every_time",
  expected_salary_text: "",
  eeo_policy: "decline_all",
  default_referral_source: "LinkedIn",
  linkedin_easy_apply_daily_warn_limit: 10,
  follow_company_on_linkedin: false,
};

const PRESET_COUNTRIES = [
  "Singapore",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "Malaysia",
  "India",
  "United Arab Emirates",
  "Germany",
];

export function ApplicationProfileSettings({
  settings,
  onChange,
}: ApplicationProfileSettingsProps) {
  const profile: CandidateApplicationProfile = {
    ...DEFAULT_APPLICATION_PROFILE,
    ...(settings.application_profile || {}),
    work_authorizations: settings.application_profile?.work_authorizations || [],
  };

  const updateProfile = (patch: Partial<CandidateApplicationProfile>) => {
    onChange("application_profile", {
      ...profile,
      ...patch,
    });
  };

  const [newCountry, setNewCountry] = useState("Singapore");
  const [answerBank, setAnswerBank] = useState<AnswerBankEntry[]>([]);
  const [loadingBank, setLoadingBank] = useState(true);
  const [newPrompt, setNewPrompt] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [newAnswerCountry, setNewAnswerCountry] = useState("");
  const [savingBank, setSavingBank] = useState(false);
  const [bankMsg, setBankMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auto-apply/answer-bank")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.entries)) setAnswerBank(d.entries);
      })
      .catch(() => {})
      .finally(() => setLoadingBank(false));
  }, []);

  const addWorkAuthCountry = () => {
    const clean = newCountry.trim();
    if (!clean) return;
    if (
      profile.work_authorizations.some(
        (w) => w.country.toLowerCase() === clean.toLowerCase()
      )
    ) {
      return;
    }
    const next: WorkAuthorizationRule[] = [
      ...profile.work_authorizations,
      { country: clean, authorized: true, requires_sponsorship: false },
    ];
    updateProfile({ work_authorizations: next });
  };

  const updateWorkAuthRow = (index: number, patch: Partial<WorkAuthorizationRule>) => {
    const next = profile.work_authorizations.map((row, idx) =>
      idx === index ? { ...row, ...patch } : row
    );
    updateProfile({ work_authorizations: next });
  };

  const removeWorkAuthRow = (index: number) => {
    updateProfile({
      work_authorizations: profile.work_authorizations.filter((_, idx) => idx !== index),
    });
  };

  const handleAddAnswerBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim() || !newAnswer.trim()) return;
    setSavingBank(true);
    setBankMsg(null);
    try {
      const res = await fetch("/api/auto-apply/answer-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt_text: newPrompt.trim(),
          answer_value: newAnswer.trim(),
          country_code: newAnswerCountry.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.entry) {
        setAnswerBank((prev) => [
          data.entry,
          ...prev.filter((item) => item.id !== data.entry.id),
        ]);
        setNewPrompt("");
        setNewAnswer("");
        setNewAnswerCountry("");
        setBankMsg("Saved to Answer Bank.");
      }
    } finally {
      setSavingBank(false);
    }
  };

  const handleDeleteAnswerBank = async (id: string) => {
    const res = await fetch(`/api/auto-apply/answer-bank?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setAnswerBank((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro Banner */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-indigo-950 space-y-1">
          <p className="font-bold">Zero-Guessing Application Profile</p>
          <p className="text-indigo-800 leading-relaxed">
            Auto Apply never uses AI to guess legal, immigration, salary, or EEO questions. Configure your explicit country rules below so forms pre-fill accurately for your final review—anything left unconfigured pauses for your direct input.
          </p>
        </div>
      </div>

      {/* 1. Country Work Authorization & Sponsorship */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-600" />
              Work Authorization & Visa Sponsorship by Country
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Matched automatically against the job&apos;s location during Auto Apply.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={newCountry}
              onChange={(e) => setNewCountry(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800"
            >
              {PRESET_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addWorkAuthCountry}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Country
            </button>
          </div>
        </div>

        {profile.work_authorizations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-500">
            No country rules saved yet. Auto Apply will pause and ask you directly whenever a form asks about work authorization or visa sponsorship.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {profile.work_authorizations.map((rule, idx) => (
              <div
                key={rule.country}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <span className="font-semibold text-sm text-slate-900 min-w-[160px]">
                  {rule.country}
                </span>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={rule.authorized}
                      onChange={(e) =>
                        updateWorkAuthRow(idx, { authorized: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Legally authorized to work
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={rule.requires_sponsorship}
                      onChange={(e) =>
                        updateWorkAuthRow(idx, { requires_sponsorship: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Requires sponsorship (now or future)
                  </label>
                  <button
                    type="button"
                    onClick={() => removeWorkAuthRow(idx)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer"
                    title="Remove rule"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Availability, Compensation & EEO Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-600" />
            Availability & Standard Logistics
          </h3>

          <div className="space-y-3 text-xs sm:text-sm">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Notice Period
              </label>
              <input
                type="text"
                value={profile.notice_period || ""}
                onChange={(e) => updateProfile({ notice_period: e.target.value })}
                placeholder="e.g., 1 month, 2 weeks, Immediate"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Earliest Start Date (optional)
              </label>
              <input
                type="text"
                value={profile.earliest_start_date || ""}
                onChange={(e) => updateProfile({ earliest_start_date: e.target.value })}
                placeholder="e.g., Immediately or 30 days from offer"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Default &ldquo;How did you hear about us?&rdquo;
              </label>
              <input
                type="text"
                value={profile.default_referral_source || ""}
                onChange={(e) => updateProfile({ default_referral_source: e.target.value })}
                placeholder="e.g., LinkedIn, Company Website"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Willing to Relocate?
              </label>
              <select
                value={
                  profile.willing_to_relocate === true
                    ? "yes"
                    : profile.willing_to_relocate === false
                      ? "no"
                      : "ask"
                }
                onChange={(e) =>
                  updateProfile({
                    willing_to_relocate:
                      e.target.value === "yes"
                        ? true
                        : e.target.value === "no"
                          ? false
                          : null,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 bg-white"
              >
                <option value="ask">Ask me per application</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-indigo-600" />
            Salary, EEO & LinkedIn Safety Rules
          </h3>

          <div className="space-y-4 text-xs sm:text-sm">
            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                Salary Expectation Disclosure
              </label>
              <div className="space-y-1.5">
                {(
                  [
                    ["ask_every_time", "Ask me every time (Recommended)"],
                    ["prefer_not_to_disclose", "Prefer not to disclose on optional fields"],
                    ["use_saved_expectation", "Use saved salary expectation below"],
                  ] as Array<[SalaryDisclosurePolicy, string]>
                ).map(([val, label]) => (
                  <label key={val} className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="radio"
                      name="salary_disclosure_policy"
                      checked={profile.salary_disclosure_policy === val}
                      onChange={() => updateProfile({ salary_disclosure_policy: val })}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              {profile.salary_disclosure_policy === "use_saved_expectation" && (
                <input
                  type="text"
                  value={profile.expected_salary_text || ""}
                  onChange={(e) => updateProfile({ expected_salary_text: e.target.value })}
                  placeholder="e.g., 140000 USD / year"
                  className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                Voluntary EEO / Demographic Disclosures
              </label>
              <div className="space-y-1.5">
                {(
                  [
                    ["decline_all", 'Automatically select "Decline to self-identify / Prefer not to say"'],
                    ["ask_every_time", "Ask me every time"],
                  ] as Array<[EeoDisclosurePolicy, string]>
                ).map(([val, label]) => (
                  <label key={val} className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="radio"
                      name="eeo_policy"
                      checked={profile.eeo_policy === val}
                      onChange={() => updateProfile({ eeo_policy: val })}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <label className="block font-semibold text-slate-700">
                LinkedIn Easy Apply Daily Soft Warning Limit
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={profile.linkedin_easy_apply_daily_warn_limit ?? 10}
                  onChange={(e) =>
                    updateProfile({
                      linkedin_easy_apply_daily_warn_limit: Math.max(
                        1,
                        Number(e.target.value) || 10
                      ),
                    })
                  }
                  className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-900"
                />
                <span className="text-xs text-slate-500">
                  Warns before starting additional Easy Apply runs in 24h
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={Boolean(profile.follow_company_on_linkedin)}
                  onChange={(e) =>
                    updateProfile({ follow_company_on_linkedin: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                Allow &ldquo;Follow company&rdquo; checkbox on LinkedIn Easy Apply (unchecked by default)
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Saved Candidate Answer Bank */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              Saved Answer Bank ({answerBank.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Confirmed answers reused deterministically across future ATS forms. You can also save new answers with 1 click during application review.
            </p>
          </div>
          {bankMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {bankMsg}
            </span>
          )}
        </div>

        <form onSubmit={handleAddAnswerBank} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder="Exact question (e.g. Do you have a valid driver's license?)"
            className="md:col-span-5 px-3 py-2 text-xs rounded-lg border border-slate-300"
          />
          <input
            type="text"
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            placeholder="Confirmed answer (e.g. Yes)"
            className="md:col-span-4 px-3 py-2 text-xs rounded-lg border border-slate-300"
          />
          <input
            type="text"
            value={newAnswerCountry}
            onChange={(e) => setNewAnswerCountry(e.target.value)}
            placeholder="Country (optional)"
            className="md:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300"
          />
          <button
            type="submit"
            disabled={savingBank || !newPrompt.trim() || !newAnswer.trim()}
            className="md:col-span-1 inline-flex items-center justify-center px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
          >
            {savingBank ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add"}
          </button>
        </form>

        {loadingBank ? (
          <p className="text-xs text-slate-400">Loading saved answers...</p>
        ) : answerBank.length === 0 ? (
          <p className="text-xs text-slate-500">No saved answers yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {answerBank.map((entry) => (
              <div
                key={entry.id}
                className="p-3 flex items-start justify-between gap-3 bg-white hover:bg-slate-50/70"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900">
                      {entry.prompt_text}
                    </span>
                    {entry.is_sensitive && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Sensitive
                      </span>
                    )}
                    {entry.country_code && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {entry.country_code}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-indigo-700 font-medium break-words">
                    Answer: {entry.answer_value}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAnswerBank(entry.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer shrink-0"
                  title="Delete saved answer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
