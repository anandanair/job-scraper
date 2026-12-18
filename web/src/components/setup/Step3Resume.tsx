"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { SetupResumeSummary, summarizeResumeForSetup } from "@/lib/setup/searchSuggestions";
import { RESUME_REVIEW_PENDING_KEY } from "@/lib/setup/firstRun";

interface Step3ResumeProps {
  onBack: () => void;
  onNext: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;

const READING_MESSAGES = [
  "Reading your resume…",
  "Finding your jobs and skills…",
  "Almost done…",
];

/** Turns parser / AI errors into something a non-technical person can act on. */
function friendlyUploadError(message: string | undefined): string {
  const m = (message || "").toLowerCase();
  if (m.includes("readable text")) {
    return "We couldn't find any text in this PDF. It may be a scanned image. Try a PDF exported from Word or Google Docs.";
  }
  if (m.includes("429") || m.includes("quota") || m.includes("rate limit") || m.includes("resource exhausted")) {
    return "Your AI key hit its limit for now. Wait a minute and try again.";
  }
  if (m.includes("api key") || m.includes("401") || m.includes("403") || m.includes("unauthorized")) {
    return "Your AI key was refused. Go back one step and check it.";
  }
  if (m.includes("pdf") || m.includes("10 mb") || m.includes("choose a")) {
    return message as string;
  }
  return "We couldn't read this resume. Try another PDF. One exported from Word or Google Docs works best.";
}

export function Step3Resume({ onBack, onNext }: Step3ResumeProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<SetupResumeSummary | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [readingIdx, setReadingIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Coming back to this step: show the resume that's already saved.
  useEffect(() => {
    let alive = true;
    fetch("/api/base-resume")
      .then((res) => (res.ok && res.headers.get("content-type")?.includes("application/json") ? res.json() : null))
      .then((resume) => {
        if (!alive || !resume) return;
        const s = summarizeResumeForSetup(resume);
        if (s.name || s.experienceCount > 0) setSummary(s);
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

  const uploadFile = async (file: File) => {
    setError(null);
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("That isn't a PDF. Save your resume as a PDF and try again.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That file is over 10 MB. Try a smaller PDF.");
      return;
    }

    setFileName(file.name);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/setup/upload-resume", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setSummary(data.profile || null);
    } catch (err: any) {
      setError(friendlyUploadError(err?.message));
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void uploadFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !isUploading) void uploadFile(file);
  };

  const finish = (needsReview: boolean) => {
    try {
      if (needsReview) localStorage.setItem(RESUME_REVIEW_PENDING_KEY, "1");
      else localStorage.removeItem(RESUME_REVIEW_PENDING_KEY);
    } catch {}
    onNext();
  };

  const openPicker = () => inputRef.current?.click();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <FileText className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">Add your resume</h2>
          <p className="text-xs text-muted-foreground">
            JobTrack reads it to score every job and to suggest what to search for.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleFileInput}
      />

      {isLoadingExisting ? (
        <div className="flex h-48 items-center justify-center rounded-2xl border border-border bg-muted/40">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : isUploading ? (
        <div className="flex h-56 flex-col items-center justify-center gap-3 rounded-2xl border border-primary-border bg-primary-soft/40 text-center">
          <Loader2 className="size-7 animate-spin text-primary" />
          <p className="text-sm font-semibold text-foreground" aria-live="polite">
            {READING_MESSAGES[readingIdx]}
          </p>
          <p className="text-xs text-muted-foreground">{fileName} · this usually takes 10–30 seconds</p>
        </div>
      ) : summary && !error ? (
        <div className="rounded-2xl border border-success-border bg-success-soft/50 p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-success" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-foreground">
                {summary.name ? `Got it, ${summary.name.split(" ")[0]}.` : "Got it."} Does this look right?
              </p>
              <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-3">
                  <dt className="text-[11px] text-muted-foreground">Latest role</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Briefcase className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{summary.latestRole || "Not found"}</span>
                  </dd>
                  {summary.latestCompany && (
                    <dd className="truncate text-xs text-muted-foreground">{summary.latestCompany}</dd>
                  )}
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <dt className="text-[11px] text-muted-foreground">Jobs found</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-foreground">{summary.experienceCount}</dd>
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <dt className="text-[11px] text-muted-foreground">Skills found</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-foreground">{summary.skillsCount}</dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={openPicker}
                className="mt-3 text-xs font-semibold text-primary hover:text-primary-soft-foreground"
              >
                Use a different file
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {error && (
            <div
              className="flex items-start gap-3 rounded-xl border border-danger-border bg-danger-soft p-4 text-xs text-danger-soft-foreground"
              role="alert"
            >
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" />
              <div>
                <p className="font-semibold">That didn&apos;t work</p>
                <p className="mt-0.5">{error}</p>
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
            className={`flex h-56 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center transition ${
              isDragging
                ? "border-primary bg-primary-soft/50"
                : "border-border-strong bg-muted/40 hover:border-primary/60 hover:bg-muted"
            }`}
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <UploadCloud className="size-6" />
            </span>
            <span className="text-sm font-semibold text-foreground">
              {error ? "Try another file" : "Drop your resume here, or click to choose"}
            </span>
            <span className="text-xs text-muted-foreground">PDF, up to 10 MB</span>
          </button>
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onBack}
          disabled={isUploading}
          className="rounded-xl border border-border-strong px-5 py-3 text-xs font-semibold text-foreground-secondary transition hover:bg-muted"
        >
          Back
        </button>
        {summary && !error && !isUploading && (
          <>
            <button
              type="button"
              onClick={() => finish(true)}
              className="rounded-xl border border-border-strong px-5 py-3 text-xs font-semibold text-foreground-secondary transition hover:bg-muted"
            >
              Fix later in Resume Studio
            </button>
            <button
              type="button"
              onClick={() => finish(false)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 transition hover:bg-primary/90"
            >
              <span>Looks right</span>
              <ArrowRight className="size-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
