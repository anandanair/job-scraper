"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  Lightbulb,
  Loader2,
  MapPin,
  Maximize2,
  Sparkles,
  Star,
  ThumbsDown,
} from "lucide-react";
import type { Job } from "@/types";
import { buildResumePdfFilename, classifyAtsEffort } from "@/lib/daily-sprint";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import MarkdownRenderer from "@/components/jobs/MarkdownRenderer";
import { homeCard, iconPill, sectionLabel, segmentItem, segmentTrack } from "@/components/shared/surfaces";

type CardTab = "highlights" | "description" | "intel";

interface ApplySprintCardProps {
  job: Job;
  cardIndex: number;
  totalInDeck: number;
  candidateName: string;
  referenceTimeMs: number;
  hasApiKey: boolean;
  onTailorNow: (jobId: string) => Promise<void>;
  isTailoring: boolean;
  onPreviewPdf: (resumeId: string, title: string) => void;
  onMarkApplied: (job: Job) => Promise<void>;
  isMarkingApplied: boolean;
  onSnooze: (job: Job) => Promise<void>;
  onPass: (job: Job) => Promise<void>;
  onOpenIntel: () => void;
  /** Phones: open the Apply Kit bottom sheet. */
  onOpenKit: () => void;
}

const SKILLS_COLLAPSED = 4;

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
  const fmt = (val: number) => (val >= 1000 ? `${Math.round(val / 1000)}k` : String(val));
  if (job.salary_min && job.salary_max) {
    return `${currency}${fmt(job.salary_min)}–${fmt(job.salary_max)}`;
  }
  return `${currency}${fmt((job.salary_min || job.salary_max) as number)}`;
}

/**
 * Sprint job card. Parent keys it by job_id, so per-job UI state resets on each new job.
 * The action bar stays visible: pinned to the card bottom on desktop and to the screen bottom on phones.
 */
export function ApplySprintCard({
  job,
  cardIndex,
  totalInDeck,
  candidateName,
  referenceTimeMs,
  hasApiKey,
  onTailorNow,
  isTailoring,
  onPreviewPdf,
  onMarkApplied,
  isMarkingApplied,
  onSnooze,
  onPass,
  onOpenIntel,
  onOpenKit,
}: ApplySprintCardProps) {
  const [hasOpenedExternal, setHasOpenedExternal] = useState(false);
  const [activeTab, setActiveTab] = useState<CardTab>("highlights");
  const [showAllSkills, setShowAllSkills] = useState(false);

  const resumeId =
    job.customized_resume_id || (job.customized_resumes as { id?: string } | null)?.id || null;

  const totalScore = job.total_score ?? job.resume_score ?? 0;
  const effort = classifyAtsEffort(job.application_url, job.provider);
  const salaryLabel = formatSalary(job);

  const scrapedMs = job.scraped_at ? new Date(job.scraped_at).getTime() : 0;
  const ageHours = scrapedMs ? Math.max(0, (referenceTimeMs - scrapedMs) / (1000 * 60 * 60)) : Infinity;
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

  const downloadFilename = buildResumePdfFilename(candidateName, job.company, job.job_title);
  const downloadUrl = resumeId
    ? `/api/customized_resumes/${resumeId}/pdf?download=true&filename=${encodeURIComponent(downloadFilename)}`
    : null;

  const scoreCircumference = 2 * Math.PI * 18;
  const scoreOffset = scoreCircumference * (1 - Math.max(0, Math.min(100, totalScore)) / 100);
  const scoreColor =
    totalScore >= 80 ? "stroke-success" : totalScore >= 65 ? "stroke-primary" : "stroke-warning";

  // Which step the user is on: 1 resume → 2 open the form → 3 mark applied.
  const currentStep = !resumeId ? 1 : !hasOpenedExternal ? 2 : 3;

  return (
    <article
      style={{ animation: "var(--animate-card-enter)" }}
      className={`${homeCard} flex flex-col overflow-clip lg:h-full lg:min-h-0`}
    >
      {/* Header */}
      <header className="shrink-0 px-4 pt-4 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-sm font-bold ${getCompanyAvatarClass(
                job.company,
              )}`}
            >
              {getCompanyInitials(job.company)}
            </div>
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-muted-foreground">
                <span className="tabular-nums">
                  {cardIndex + 1} of {totalInDeck}
                </span>
                {isFresh && (
                  <span className="inline-flex items-center gap-1 text-orange">
                    <Flame className="size-3" />
                    New {ageHours < 24 ? `${Math.max(1, Math.round(ageHours))}h ago` : "this week"}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5" title={effort.label}>
                  <span
                    className={`size-1.5 rounded-full ${
                      effort.tier === "fast"
                        ? "bg-success"
                        : effort.tier === "long"
                          ? "bg-warning"
                          : "bg-subtle-foreground"
                    }`}
                  />
                  {effort.badge}
                </span>
                {job.is_interested === true && (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Star className="size-3 fill-primary/30" /> Locked in
                  </span>
                )}
              </div>

              <h2 className="text-lg font-bold leading-snug tracking-tight text-foreground sm:text-xl">
                {job.job_title}
              </h2>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-semibold text-foreground-secondary">
                  <Briefcase className="size-3.5 text-subtle-foreground" />
                  {job.company}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5 text-subtle-foreground" />
                  {job.location || "Remote"}
                </span>
                {job.workplace_type && <span className="capitalize">{job.workplace_type}</span>}
                {salaryLabel && (
                  <span className="font-semibold text-success-soft-foreground">{salaryLabel}</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenIntel}
            className="group flex shrink-0 flex-col items-center gap-0.5 rounded-xl px-2 py-1 transition-colors hover:bg-muted cursor-pointer"
            title="See the full score breakdown"
          >
            <span className="relative size-12">
              <svg className="size-12 -rotate-90" viewBox="0 0 44 44" aria-hidden>
                <circle cx="22" cy="22" r="18" fill="none" strokeWidth="4" className="stroke-border" />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={scoreCircumference}
                  strokeDashoffset={scoreOffset}
                  className={`transition-[stroke-dashoffset] duration-700 ease-out ${scoreColor}`}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold tabular-nums text-foreground">
                {totalScore}%
              </span>
            </span>
            <span className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
              ATS {job.resume_score ?? totalScore}%
              {job.dream_score !== null && job.dream_score !== undefined && (
                <span className="inline-flex items-center gap-0.5">
                  · <Star className="size-2.5 fill-warning text-warning" />
                  {job.dream_score}%
                </span>
              )}
            </span>
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className={segmentTrack} role="tablist">
            {(
              [
                { id: "highlights", label: "Highlights" },
                { id: "description", label: "Description" },
                { id: "intel", label: "Company" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={segmentItem(activeTab === tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenIntel}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
            title="Company report"
          >
            <Building2 className="size-3.5" />
            <span className="hidden sm:inline">Company report</span>
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="custom-scrollbar px-4 py-4 sm:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {activeTab === "highlights" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <section className="border-l-2 border-success/70 pl-3.5">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <CheckCircle2 className="size-3.5 text-success" />
                  Why you fit
                </h3>
                {strengths.length > 0 ? (
                  <ul className="space-y-1.5 text-[13px] leading-relaxed text-foreground-secondary">
                    {strengths.map((item, idx) => (
                      <li key={`${item}-${idx}`} className="flex items-start gap-2">
                        <Check className="mt-1 size-3 shrink-0 text-success" strokeWidth={3} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">
                    Strong resume match ({job.resume_score ?? totalScore}%).
                  </p>
                )}
              </section>

              <section className="border-l-2 border-warning/70 pl-3.5">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <AlertTriangle className="size-3.5 text-warning" />
                  Watch out
                </h3>
                {redFlags.length > 0 || gaps.length > 0 ? (
                  <ul className="space-y-1.5 text-[13px] leading-relaxed text-foreground-secondary">
                    {redFlags.map((flag, idx) => (
                      <li
                        key={`rf-${idx}`}
                        className="flex items-start gap-2 font-medium text-danger-soft-foreground"
                      >
                        <AlertTriangle className="mt-1 size-3 shrink-0 text-danger" />
                        <span>{flag}</span>
                      </li>
                    ))}
                    {gaps.map((gap, idx) => (
                      <li key={`gap-${idx}`} className="flex items-start gap-2">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                        <span>{gap}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">No big gaps found.</p>
                )}
              </section>
            </div>

            {matchedSkills.length > 0 && (
              <section>
                <h3 className={`${sectionLabel} mb-2`}>Matching skills</h3>
                <div className="flex flex-wrap gap-1.5">
                  {matchedSkills.map((skill, idx) => (
                    <span
                      key={skill}
                      className={`rounded-full border border-border/70 bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-foreground-secondary ${
                        !showAllSkills && idx >= SKILLS_COLLAPSED ? "max-md:hidden" : ""
                      }`}
                    >
                      {skill}
                    </span>
                  ))}
                  {!showAllSkills && matchedSkills.length > SKILLS_COLLAPSED && (
                    <button
                      type="button"
                      onClick={() => setShowAllSkills(true)}
                      className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-soft md:hidden cursor-pointer"
                    >
                      Show {matchedSkills.length - SKILLS_COLLAPSED} more
                    </button>
                  )}
                </div>
              </section>
            )}

            {breakdown?.actionable_advice && (
              <section className="border-l-2 border-primary/70 pl-3.5">
                <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Lightbulb className="size-3.5 text-primary" />
                  How to pitch yourself
                </h3>
                <p className="text-[13px] leading-relaxed text-foreground-secondary">
                  {breakdown.actionable_advice}
                </p>
              </section>
            )}
          </div>
        )}

        {activeTab === "description" &&
          (job.description ? (
            <MarkdownRenderer content={job.description} compact />
          ) : (
            <p className="text-xs text-muted-foreground">No job description available.</p>
          ))}

        {activeTab === "intel" &&
          (companyIntel ? (
            <div className="space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {companyIntel.glassdoor_rating && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/60 px-2.5 py-1 font-semibold text-foreground-secondary">
                    <Star className="size-3 fill-warning text-warning" />
                    {companyIntel.glassdoor_rating}/5 Glassdoor
                    {companyIntel.glassdoor_reviews_count
                      ? ` (${companyIntel.glassdoor_reviews_count} reviews)`
                      : ""}
                  </span>
                )}
                {companyIntel.industry && (
                  <span className="rounded-full border border-border/70 bg-muted/60 px-2.5 py-1 text-foreground-secondary">
                    {companyIntel.industry}
                  </span>
                )}
                {companyIntel.headquarters && (
                  <span className="rounded-full border border-border/70 bg-muted/60 px-2.5 py-1 text-foreground-secondary">
                    HQ: {companyIntel.headquarters}
                  </span>
                )}
              </div>
              {companyIntel.summary && (
                <p className="leading-relaxed text-foreground-secondary">{companyIntel.summary}</p>
              )}
              {companyIntel.pulse_summary && (
                <p className="leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground-secondary">Recent news: </span>
                  {companyIntel.pulse_summary}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No company info saved yet.{" "}
              <button
                type="button"
                onClick={onOpenIntel}
                className="font-semibold text-primary underline cursor-pointer"
              >
                Open the company report
              </button>{" "}
              to look it up.
            </div>
          ))}
      </div>

      {/* Action bar: sticks to the screen bottom on phones, to the card bottom on desktop */}
      <footer className="sticky bottom-0 z-10 shrink-0 border-t border-border/70 bg-card/95 px-3 py-2.5 backdrop-blur-md sm:px-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          {/* Steps */}
          <ol className="order-1 flex flex-1 items-center gap-1 sm:gap-1.5 lg:order-2" aria-label="Apply steps">
            {/* 1. Resume */}
            <li className="flex flex-1 items-center gap-1">
              {resumeId && downloadUrl ? (
                <>
                  <a href={downloadUrl} title={`Download ${downloadFilename}`} className={stepClass(currentStep, 1)}>
                    <StepMark step={1} current={currentStep} />
                    Resume
                    <Download className="size-3.5 opacity-70 max-sm:hidden" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onPreviewPdf(resumeId, `${job.company} — ${job.job_title}`)}
                    className={`${iconPill} max-lg:hidden`}
                    title="Preview resume PDF"
                    aria-label="Preview resume PDF"
                  >
                    <Eye className="size-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isTailoring || !hasApiKey}
                  onClick={() => onTailorNow(job.job_id)}
                  className={stepClass(currentStep, 1)}
                  title={hasApiKey ? "Make a resume for this job" : "Add an AI key in Settings first"}
                >
                  {isTailoring ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <StepMark step={1} current={currentStep} />
                  )}
                  {isTailoring ? "Making resume..." : "Make resume"}
                  {!isTailoring && <Sparkles className="size-3.5 opacity-70 max-sm:hidden" />}
                </button>
              )}
            </li>

            {/* 2. Open the application */}
            <li className="flex flex-1">
              <a
                href={getListingUrl(job)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setHasOpenedExternal(true)}
                className={stepClass(currentStep, 2)}
              >
                <StepMark step={2} current={currentStep} />
                Apply
                <ExternalLink className="size-3.5 opacity-70 max-sm:hidden" />
              </a>
            </li>

            {/* 3. Mark applied */}
            <li className="flex flex-1">
              <button
                type="button"
                disabled={isMarkingApplied}
                onClick={() => onMarkApplied(job)}
                className={stepClass(currentStep, 3)}
              >
                {isMarkingApplied ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <StepMark step={3} current={currentStep} />
                )}
                {isMarkingApplied ? "Saving..." : "Mark applied"}
              </button>
            </li>
          </ol>

          {/* Secondary actions */}
          <div className="order-2 flex items-center gap-1.5 lg:order-1">
            <button
              type="button"
              onClick={() => onPass(job)}
              className={`${iconPill} hover:border-danger-border hover:bg-danger-soft hover:text-danger-soft-foreground`}
              title="Not interested (←)"
              aria-label="Not interested"
            >
              <ThumbsDown className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => onSnooze(job)}
              className={iconPill}
              title="Hide for 5 days (↓)"
              aria-label="Hide for 5 days"
            >
              <Clock className="size-4" />
            </button>
            <span className="mx-0.5 hidden h-5 w-px bg-border lg:block" aria-hidden />

            {resumeId && (
              <button
                type="button"
                onClick={() => onPreviewPdf(resumeId, `${job.company} — ${job.job_title}`)}
                className={`${iconPill} lg:hidden`}
                title="Preview resume PDF"
                aria-label="Preview resume PDF"
              >
                <Eye className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenKit}
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised lg:hidden cursor-pointer"
            >
              <ClipboardList className="size-4 text-primary" />
              Apply Kit
            </button>
            {resumeId && (
              <Link
                href={`/jobs/${job.job_id}/resumes/${resumeId}?source=${encodeURIComponent("/")}`}
                className={iconPill}
                title="Edit resume in Resume Studio"
                aria-label="Edit resume in Resume Studio"
              >
                <FileText className="size-4" />
              </Link>
            )}
            <Link
              href={`/jobs/${job.job_id}?source=${encodeURIComponent("/")}`}
              className={iconPill}
              title="Open full job page"
              aria-label="Open full job page"
            >
              <Maximize2 className="size-4" />
            </Link>
          </div>
        </div>
      </footer>
    </article>
  );
}

function stepClass(current: number, step: number) {
  const base =
    "inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs sm:px-3 font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
  if (step === current) {
    return `${base} bg-primary text-primary-foreground shadow-sm ring-4 ring-primary/15 hover:bg-primary/90`;
  }
  if (step < current) {
    return `${base} border border-success-border bg-success-soft text-success-soft-foreground hover:bg-success/15`;
  }
  return `${base} border border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised`;
}

function StepMark({ step, current }: { step: number; current: number }) {
  if (step < current) return <Check className="size-3.5" strokeWidth={3} />;
  return (
    <span
      className={`flex size-4 items-center justify-center rounded-full text-[10px] font-bold ${
        step === current ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground"
      }`}
    >
      {step}
    </span>
  );
}
