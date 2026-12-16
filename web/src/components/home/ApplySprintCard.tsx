"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Download,
  Eye,
  ExternalLink,
  CheckCircle2,
  Clock,
  ThumbsDown,
  FileText,
  Sparkles,
  Loader2,
  Star,
  MapPin,
  Briefcase,
  Maximize2,
  AlertTriangle,
  Building2,
  Check,
  ChevronRight,
} from "lucide-react";
import type { Job } from "@/types";
import {
  buildResumePdfFilename,
  classifyAtsEffort,
} from "@/lib/daily-sprint";
import {
  getCompanyAvatarClass,
  getCompanyInitials,
} from "@/lib/applied-status";
import MarkdownRenderer from "@/components/jobs/MarkdownRenderer";

type CardTab = "highlights" | "description" | "intel";

interface ApplySprintCardProps {
  job: Job;
  upNextJobs: Job[];
  cardIndex: number;
  totalInDeck: number;
  candidateName: string;
  referenceTimeMs: number;
  hasApiKey: boolean;
  onSelectSprintJob: (jobId: string) => void;
  onTailorNow: (jobId: string) => Promise<void>;
  isTailoring: boolean;
  onPreviewPdf: (resumeId: string, title: string) => void;
  onMarkApplied: (job: Job) => Promise<void>;
  isMarkingApplied: boolean;
  onSnooze: (job: Job) => Promise<void>;
  onPass: (job: Job) => Promise<void>;
  onOpenIntel: () => void;
}

function getListingUrl(job: Job): string {
  if (job.application_url && job.application_url.startsWith("http")) {
    return job.application_url;
  }
  if (job.provider === "linkedin") {
    return `https://www.linkedin.com/jobs/view/${job.job_id}/`;
  }
  return `https://www.mycareersfuture.gov.sg/job/${job.job_id}`;
}

function formatSalary(job: Job): string | null {
  if (!job.salary_min && !job.salary_max) return null;
  const currency = job.salary_currency || "$";
  const fmt = (val: number) =>
    val >= 1000 ? `${Math.round(val / 1000)}k` : String(val);
  if (job.salary_min && job.salary_max) {
    return `${currency}${fmt(job.salary_min)}–${fmt(job.salary_max)}`;
  }
  return `${currency}${fmt((job.salary_min || job.salary_max) as number)}`;
}

export function ApplySprintCard({
  job,
  upNextJobs,
  cardIndex,
  totalInDeck,
  candidateName,
  referenceTimeMs,
  hasApiKey,
  onSelectSprintJob,
  onTailorNow,
  isTailoring,
  onPreviewPdf,
  onMarkApplied,
  isMarkingApplied,
  onSnooze,
  onPass,
  onOpenIntel,
}: ApplySprintCardProps) {
  const [hasOpenedExternal, setHasOpenedExternal] = useState(false);
  const [activeTab, setActiveTab] = useState<CardTab>("highlights");

  useEffect(() => {
    setHasOpenedExternal(false);
    setActiveTab("highlights");
  }, [job.job_id]);

  const resumeId =
    job.customized_resume_id ||
    (job.customized_resumes as { id?: string } | null)?.id ||
    null;

  const totalScore = job.total_score ?? job.resume_score ?? 0;
  const effort = classifyAtsEffort(job.application_url, job.provider);
  const salaryLabel = formatSalary(job);

  const scrapedMs = job.scraped_at ? new Date(job.scraped_at).getTime() : 0;
  const ageHours = scrapedMs
    ? Math.max(0, (referenceTimeMs - scrapedMs) / (1000 * 60 * 60))
    : Infinity;
  const isFresh = ageHours <= 48;

  const breakdown = job.score_breakdown;
  const strengths = (
    breakdown?.key_strengths && breakdown.key_strengths.length > 0
      ? breakdown.key_strengths
      : breakdown?.matched_skills || []
  ).slice(0, 6);
  const matchedSkills = (breakdown?.matched_skills || []).slice(0, 8);
  const gaps = (breakdown?.skill_gaps || []).slice(0, 4);
  const redFlags = (breakdown?.red_flags || []).slice(0, 3);
  const companyIntel = breakdown?.company_intel;

  const downloadFilename = buildResumePdfFilename(
    candidateName,
    job.company,
    job.job_title,
  );
  const downloadUrl = resumeId
    ? `/api/customized_resumes/${resumeId}/pdf?download=true&filename=${encodeURIComponent(downloadFilename)}`
    : null;

  const scoreCircumference = 2 * Math.PI * 18;
  const scoreOffset =
    scoreCircumference * (1 - Math.max(0, Math.min(100, totalScore)) / 100);
  const scoreColor =
    totalScore >= 80
      ? "text-emerald-500"
      : totalScore >= 65
        ? "text-indigo-600"
        : "text-amber-500";

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      {/* Desktop Up Next Queue Strip */}
      {upNextJobs.length > 0 && (
        <div className="hidden lg:flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Up Next:
          </span>
          {upNextJobs.slice(0, 3).map((nextJob) => {
            const nextScore = nextJob.total_score ?? nextJob.resume_score ?? 0;
            const nextHasPdf = Boolean(
              nextJob.customized_resume_id ||
                (nextJob.customized_resumes as { id?: string } | null)?.id,
            );
            return (
              <button
                key={nextJob.job_id}
                type="button"
                onClick={() => onSelectSprintJob(nextJob.job_id)}
                className="group flex min-w-0 max-w-[235px] items-center gap-2 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-left shadow-2xs transition-all hover:border-indigo-300 hover:-translate-y-0.5 cursor-pointer"
                title={`Jump to ${nextJob.job_title} at ${nextJob.company}`}
              >
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br text-[10px] font-bold text-white ${getCompanyAvatarClass(
                    nextJob.company,
                  )}`}
                >
                  {getCompanyInitials(nextJob.company)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-zinc-800 group-hover:text-indigo-700">
                    {nextJob.company}
                  </p>
                  <p className="truncate text-[10px] text-zinc-500">
                    {nextJob.job_title}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <span className="text-[10px] font-bold text-indigo-700 tabular-nums">
                    {nextScore}%
                  </span>
                  {nextHasPdf && (
                    <span className="text-[9px] font-semibold text-emerald-600">
                      PDF
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          {totalInDeck > 4 && (
            <span className="shrink-0 text-[11px] font-medium text-zinc-400 pl-1">
              +{totalInDeck - 4} queued
            </span>
          )}
        </div>
      )}

      {/* Main Spotlight Card */}
      <div
        key={job.job_id}
        style={{ animation: "var(--animate-card-enter)" }}
        className="relative lg:flex-1 lg:min-h-0 lg:flex lg:flex-col pb-2"
      >
        {totalInDeck > 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 bottom-0 h-5 rounded-b-2xl border border-zinc-200 bg-zinc-100/80"
          />
        )}

        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          {/* Subtle Top Accent Bar */}
          <div className="h-1 w-full shrink-0 bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500" />

          <div className="flex-1 min-h-0 flex flex-col p-3.5 sm:p-4">
            {/* Header Row: Company Avatar + Title + Radial Score Gauge */}
            <div className="shrink-0 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-base font-extrabold text-white shadow-sm ${getCompanyAvatarClass(
                    job.company,
                  )}`}
                >
                  {getCompanyInitials(job.company)}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white tabular-nums">
                      #{cardIndex + 1} of {totalInDeck}
                    </span>

                    {isFresh && (
                      <span className="rounded-md border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-800">
                        🔥 Fresh {ageHours < 24 ? `${Math.max(1, Math.round(ageHours))}h` : "<48h"}
                      </span>
                    )}

                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                        effort.tier === "fast"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : effort.tier === "long"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-zinc-200 bg-zinc-50 text-zinc-700"
                      }`}
                      title={effort.label}
                    >
                      {effort.badge}
                    </span>

                    {job.is_interested === true && (
                      <span className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        ★ Locked In
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-bold tracking-tight text-zinc-900 sm:text-xl leading-snug">
                    {job.job_title}
                  </h2>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-900">
                      <Briefcase className="h-3.5 w-3.5 text-zinc-400" />
                      {job.company}
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-500">
                      <MapPin className="h-3 w-3 text-zinc-400" />
                      {job.location || "Remote"}
                    </span>
                    {job.workplace_type && (
                      <span className="rounded border border-purple-200 bg-purple-50 px-1.5 py-0.2 text-[11px] font-semibold capitalize text-purple-800">
                        {job.workplace_type}
                      </span>
                    )}
                    {salaryLabel && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.2 text-[11px] font-semibold text-emerald-800">
                        {salaryLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Radial Match Score Ring */}
              <button
                type="button"
                onClick={onOpenIntel}
                className="group flex shrink-0 flex-col items-center rounded-xl border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5 transition-all hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer"
                title="Click for full score breakdown & company intelligence"
              >
                <div className="relative h-11 w-11">
                  <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="text-zinc-200"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={scoreCircumference}
                      strokeDashoffset={scoreOffset}
                      className={`transition-all duration-500 ${scoreColor}`}
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold text-zinc-900 tabular-nums">
                    {totalScore}%
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-zinc-600">
                  <span>ATS {job.resume_score ?? totalScore}%</span>
                  {job.dream_score !== null && job.dream_score !== undefined && (
                    <span className="inline-flex items-center gap-0.5 text-amber-700">
                      · <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                      {job.dream_score}%
                    </span>
                  )}
                </div>
              </button>
            </div>

            {/* Tabbed Desktop Inspection Area */}
            <div className="mt-2.5 flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 flex items-center justify-between border-b border-zinc-200">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: "highlights", label: "Highlights & Fit" },
                      { id: "description", label: "Full Description" },
                      { id: "intel", label: "Company Intel" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        activeTab === tab.id
                          ? "text-indigo-700"
                          : "text-zinc-500 hover:text-zinc-900"
                      }`}
                    >
                      {tab.label}
                      {activeTab === tab.id && (
                        <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-indigo-600" />
                      )}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onOpenIntel}
                  className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Deep Dossier</span>
                </button>
              </div>

              <div className="mt-2.5 flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 max-lg:h-[320px]">
                {activeTab === "highlights" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          Why You Win
                        </p>
                        {strengths.length > 0 ? (
                          <ul className="space-y-1.5 text-xs text-emerald-950">
                            {strengths.map((item, idx) => (
                              <li key={`${item}-${idx}`} className="flex items-start gap-1.5">
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-zinc-500">
                            Strong ATS alignment ({job.resume_score ?? totalScore}%).
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3.5">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Watch Out / Gaps
                        </p>
                        {redFlags.length > 0 || gaps.length > 0 ? (
                          <ul className="space-y-1.5 text-xs text-amber-950">
                            {redFlags.map((flag, idx) => (
                              <li key={`rf-${idx}`} className="flex items-start gap-1.5 text-rose-800 font-medium">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                                <span>{flag}</span>
                              </li>
                            ))}
                            {gaps.map((gap, idx) => (
                              <li key={`gap-${idx}`} className="flex items-start gap-1.5">
                                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                                <span>{gap}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs font-medium text-emerald-700">
                            No major gaps or red flags detected.
                          </p>
                        )}
                      </div>
                    </div>

                    {matchedSkills.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Matched Stack
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {matchedSkills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {breakdown?.actionable_advice && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs leading-relaxed text-indigo-950">
                        <span className="font-bold text-indigo-700">Pitch Angle: </span>
                        {breakdown.actionable_advice}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "description" && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4">
                    {job.description ? (
                      <MarkdownRenderer content={job.description} compact />
                    ) : (
                      <p className="text-xs text-zinc-500">
                        No job description available.
                      </p>
                    )}
                  </div>
                )}

                {activeTab === "intel" && (
                  <div className="space-y-3">
                    {companyIntel ? (
                      <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {companyIntel.glassdoor_rating && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                              {companyIntel.glassdoor_rating}/5 Glassdoor
                              {companyIntel.glassdoor_reviews_count
                                ? ` (${companyIntel.glassdoor_reviews_count} reviews)`
                                : ""}
                            </span>
                          )}
                          {companyIntel.industry && (
                            <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-zinc-700">
                              {companyIntel.industry}
                            </span>
                          )}
                          {companyIntel.headquarters && (
                            <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-zinc-700">
                              HQ: {companyIntel.headquarters}
                            </span>
                          )}
                        </div>
                        {companyIntel.summary && (
                          <p className="leading-relaxed text-zinc-700">
                            {companyIntel.summary}
                          </p>
                        )}
                        {companyIntel.pulse_summary && (
                          <p className="leading-relaxed text-zinc-600">
                            <span className="font-semibold text-zinc-800">Recent Pulse: </span>
                            {companyIntel.pulse_summary}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500">
                        No cached company snapshot yet. Click{" "}
                        <button
                          type="button"
                          onClick={onOpenIntel}
                          className="font-semibold text-indigo-600 underline cursor-pointer"
                        >
                          Deep Dossier
                        </button>{" "}
                        to fetch live Glassdoor, HN, Reddit & GitHub signals.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Single-Row Compact 3-Step Launch Dock */}
            <div className="mt-2.5 shrink-0 rounded-xl border border-zinc-200 bg-zinc-50/80 p-2">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                {/* Step 1: Resume */}
                {resumeId && downloadUrl ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <a
                      href={downloadUrl}
                      title={`Download ${downloadFilename}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>1. PDF</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewPdf(resumeId, `${job.company} — ${job.job_title}`)
                      }
                      className="inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-white p-2 text-emerald-800 transition-colors hover:bg-emerald-50 cursor-pointer"
                      title="Preview tailored PDF"
                      aria-label="Preview tailored PDF"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isTailoring || !hasApiKey}
                    onClick={() => onTailorNow(job.job_id)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:bg-purple-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {isTailoring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{isTailoring ? "Tailoring..." : "1. Tailor"}</span>
                  </button>
                )}

                <ChevronRight className="hidden sm:block h-3.5 w-3.5 shrink-0 text-zinc-300" />

                {/* Step 2: Open Form */}
                <a
                  href={getListingUrl(job)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setHasOpenedExternal(true)}
                  className={`inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold shadow-xs transition-all whitespace-nowrap ${
                    hasOpenedExternal
                      ? "border border-indigo-300 bg-indigo-50 text-indigo-800"
                      : "bg-indigo-600 text-white hover:bg-indigo-700"
                  }`}
                >
                  <span>{hasOpenedExternal ? "2. Opened ✓" : "2. Apply"}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <ChevronRight className="hidden sm:block h-3.5 w-3.5 shrink-0 text-zinc-300" />

                {/* Step 3: Mark Applied */}
                <button
                  type="button"
                  disabled={isMarkingApplied}
                  onClick={() => onMarkApplied(job)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                    hasOpenedExternal
                      ? "bg-slate-900 text-white shadow-md ring-2 ring-indigo-400 hover:bg-slate-800"
                      : "border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                  }`}
                >
                  {isMarkingApplied ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>{isMarkingApplied ? "Saving..." : "3. Mark Applied"}</span>
                </button>
              </div>
            </div>

            {/* Compact Footer Controls */}
            <div className="mt-2 shrink-0 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSnooze(job)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 font-medium text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                  title="Hide this card for 5 days (Shortcut: ↓)"
                >
                  <Clock className="h-3 w-3" />
                  <span>Snooze 5d</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPass(job)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 font-medium text-zinc-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  title="Mark Not Interested (Shortcut: ←)"
                >
                  <ThumbsDown className="h-3 w-3" />
                  <span>Pass</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                {resumeId && (
                  <Link
                    href={`/jobs/${job.job_id}/resumes/${resumeId}?source=${encodeURIComponent("/")}`}
                    className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-900"
                  >
                    <FileText className="h-3 w-3" />
                    <span>Studio</span>
                  </Link>
                )}
                <Link
                  href={`/jobs/${job.job_id}?source=${encodeURIComponent("/")}`}
                  className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-900"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Full Page</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
