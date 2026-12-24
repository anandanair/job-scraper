"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { SetupResumeSummary, summarizeResumeForSetup } from "@/lib/setup/searchSuggestions";
import { RESUME_REVIEW_PENDING_KEY } from "@/lib/setup/firstRun";
import { useResumeUpload } from "@/components/resume/useResumeUpload";
import type { Resume } from "@/types";
import { ResumeOutline } from "./ResumeOutline";

/** "ANAND NAIR" -> "Anand"; keeps mixed-case names as written. */
function firstName(full: string): string {
  const first = full.trim().split(/\s+/)[0] || "";
  return first === first.toUpperCase() ? first.charAt(0) + first.slice(1).toLowerCase() : first;
}
import {
  SetupStepLayout,
  setupGhostButton,
  setupPrimaryButton,
  setupSecondaryButton,
  stepEyebrow,
} from "./SetupLayout";

interface Step3ResumeProps {
  onBack: () => void;
  onNext: () => void;
}

const READING_MESSAGES = [
  "Reading your resume…",
  "Finding your jobs and skills…",
  "Almost done…",
];

export function Step3Resume({ onBack, onNext }: Step3ResumeProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<SetupResumeSummary | null>(null);
  // The full resume as read, for the section outline.
  const [readResume, setReadResume] = useState<Resume | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(true);
  const [readingIdx, setReadingIdx] = useState(0);
  const { upload, dialog, fileName, error, isUploading } = useResumeUpload({
    keyHint: "Go back one step and check it.",
    onSaved: (resume, profile) => {
      setSummary(profile);
      setReadResume(resume);
    },
  });
  const [isDragging, setIsDragging] = useState(false);

  // Coming back to this step: show the resume that's already saved.
  useEffect(() => {
    let alive = true;
    fetch("/api/base-resume")
      .then((res) => (res.ok && res.headers.get("content-type")?.includes("application/json") ? res.json() : null))
      .then((resume) => {
        if (!alive || !resume) return;
        const s = summarizeResumeForSetup(resume);
        if (s.name || s.experienceCount > 0) {
          setSummary(s);
          setReadResume(resume as Resume);
        }
      })
      .catch(() => {})
      .finally(() => alive && setIsLoadingExisting(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!isUploading) return;
    setReadingIdx(0);
    const t = setInterval(() => setReadingIdx((i) => Math.min(i + 1, READING_MESSAGES.length - 1)), 4000);
    return () => clearInterval(t);
  }, [isUploading]);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void upload(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !isUploading) void upload(file);
  };

  const finish = (askedForReview: boolean) => {
    const needsReview = askedForReview || Boolean(summary?.unplacedCount);
    try {
      if (needsReview) localStorage.setItem(RESUME_REVIEW_PENDING_KEY, "1");
      else localStorage.removeItem(RESUME_REVIEW_PENDING_KEY);
    } catch {}
    onNext();
  };

  const openPicker = () => inputRef.current?.click();
  const showSummary = Boolean(summary && !error && !isUploading && !isLoadingExisting);

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(3)}
      title="Add your resume"
      description="Shortlisted reads it to score every job and to suggest what to search for."
      width="lg"
      footer={
        <>
          <button type="button" onClick={onBack} disabled={isUploading} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          {showSummary && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => finish(true)} className={setupSecondaryButton}>
                Fix later in Resume Studio
              </button>
              <button type="button" onClick={() => finish(false)} className={setupPrimaryButton}>
                Looks right <ArrowRight className="size-4" />
              </button>
            </div>
          )}
        </>
      }
    >
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={handleFileInput} />
      {dialog}

      {isLoadingExisting ? (
        <div className="flex h-72 items-center justify-center rounded-3xl border border-border/70 bg-muted/40">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : isUploading ? (
        <div className="relative flex h-72 flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl border border-hero-primary-border bg-linear-to-br from-hero-primary-start via-hero-primary-mid to-hero-primary-end text-center">
          <div className="relative">
            <span className="absolute inset-0 animate-ping rounded-2xl bg-primary/20" aria-hidden />
            <span className="relative flex size-16 items-center justify-center rounded-2xl bg-card text-primary shadow-md">
              <FileText className="size-8" />
            </span>
          </div>
          <div>
            <p className="text-base font-semibold text-foreground" aria-live="polite">
              {READING_MESSAGES[readingIdx]}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{fileName} · usually 10–30 seconds</p>
          </div>
        </div>
      ) : showSummary && summary ? (
        <div className="space-y-4 animate-card-enter">
          <div className="relative overflow-hidden rounded-3xl border border-hero-emerald-border bg-linear-to-br from-hero-emerald-start via-hero-emerald-mid to-hero-emerald-end p-6">
            <div className="flex items-center gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-success text-success-foreground shadow-md">
                <CheckCircle2 className="size-7" />
              </span>
              <div className="min-w-0">
                <p className="text-lg font-bold text-foreground">
                  {summary.name ? `Nice to meet you, ${firstName(summary.name)}.` : "Got it."}
                </p>
                <p className="text-sm text-foreground-secondary">
                  Have a quick look below. If something&apos;s off, you can fix it later in Resume Studio.
                </p>
                {summary.unplacedCount ? (
                  <p className="mt-1 text-xs text-warning-soft-foreground">
                    We couldn&apos;t place {summary.unplacedCount} {summary.unplacedCount === 1 ? "line" : "lines"}. They&apos;re
                    kept under &ldquo;Other&rdquo; so you can move them in Resume Studio.
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {summary.latestRole && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1.5 text-foreground-secondary">
                <Briefcase className="size-3.5 text-primary" />
                {summary.latestRole}
                {summary.latestCompany ? ` · ${summary.latestCompany}` : ""}
              </span>
            )}
            <span className="rounded-full border border-border/70 bg-card px-3 py-1.5 text-foreground-secondary">
              {summary.experienceCount} {summary.experienceCount === 1 ? "job" : "jobs"}
            </span>
            <span className="rounded-full border border-border/70 bg-card px-3 py-1.5 text-foreground-secondary">
              {summary.skillsCount} skills
            </span>
            <button
              type="button"
              onClick={openPicker}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold text-primary hover:bg-primary-soft/60"
            >
              <UploadCloud className="size-3.5" /> Use another file
            </button>
          </div>

          {readResume ? (
            <ResumeOutline resume={readResume} />
          ) : (
            <div className="flex h-32 items-center justify-center rounded-2xl border border-border/70 bg-muted/30">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div
              className="flex items-start gap-3 rounded-2xl border border-danger-border bg-danger-soft p-4 text-sm text-danger-soft-foreground animate-card-enter"
              role="alert"
            >
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" />
              <div>
                <p className="font-semibold">That didn&apos;t work</p>
                <p className="mt-0.5 text-xs">{error}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={openPicker}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`group relative flex h-72 w-full flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl border-2 border-dashed text-center transition-all ${
              isDragging
                ? "scale-[1.01] border-primary bg-primary-soft/60"
                : "border-border-strong bg-linear-to-br from-hero-primary-start via-card to-hero-primary-end hover:border-primary/60"
            }`}
          >
            <span className="flex size-16 items-center justify-center rounded-2xl bg-card text-primary shadow-md ring-1 ring-border/60 transition-transform group-hover:-translate-y-1">
              <UploadCloud className="size-8" />
            </span>
            <span>
              <span className="block text-base font-semibold text-foreground">
                {error ? "Try another file" : "Drop your resume here"}
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                or <span className="font-semibold text-primary">choose a file</span> · PDF up to 10 MB
              </span>
            </span>
          </button>
          <p className="text-center text-xs text-muted-foreground">
            Tip: a PDF saved from Word or Google Docs reads best.
          </p>
        </div>
      )}
    </SetupStepLayout>
  );
}
