"use client";

import React, { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { ResumeOutline } from "@/components/setup/ResumeOutline";
import { countResumeEdits, describeResumeEdits } from "@/lib/setup/resumeEdits";
import { checkResumeFile, friendlyUploadError, hasSavedResume } from "@/lib/setup/resumeUpload";
import type { SetupResumeSummary } from "@/lib/setup/searchSuggestions";
import type { Resume } from "@/types";

interface UseResumeUploadOptions {
  /** The new resume is saved. `replaced` is false when there was none before. */
  onSaved: (resume: Resume, profile: SetupResumeSummary, replaced: boolean) => void;
  /** Where to fix a refused AI key, e.g. "Check it in Settings." */
  keyHint: string;
  /** Edits on screen that haven't been saved yet, which a new resume would discard. */
  hasUnsavedEdits?: boolean;
}

interface ReadResume {
  resume: Resume;
  profile: SetupResumeSummary;
}

interface PendingReplace extends ReadResume {
  current: Resume;
}

/**
 * Upload a resume PDF: read it, and when one is already saved, show what was found and ask
 * before replacing it. Render `dialog` next to the control that calls `upload`.
 */
export function useResumeUpload({ onSaved, keyHint, hasUnsavedEdits }: UseResumeUploadOptions) {
  const [phase, setPhase] = useState<"idle" | "reading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingReplace | null>(null);

  const save = async (read: ReadResume, replaced: boolean) => {
    setError(null);
    setPhase("saving");
    try {
      const res = await fetch("/api/setup/upload-resume", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume: read.resume }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      setPending(null);
      onSaved(data.resume as Resume, read.profile, replaced);
    } catch (err) {
      setError((err instanceof Error && err.message) || "We couldn't save this resume. Try again.");
    } finally {
      setPhase("idle");
    }
  };

  const upload = async (file: File) => {
    setError(null);
    const problem = checkResumeFile(file);
    if (problem) {
      setError(problem);
      return;
    }

    setFileName(file.name);
    setPhase("reading");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/setup/upload-resume", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      const read: ReadResume = { resume: data.resume, profile: data.profile };

      // If we can't tell whether a resume is saved, stop rather than overwrite it.
      const currentRes = await fetch("/api/base-resume");
      if (!currentRes.ok) throw new Error("");
      const current = (await currentRes.json()) as Resume | null;

      if (current && hasSavedResume(current)) {
        setPending({ ...read, current });
        setPhase("idle");
      } else {
        await save(read, false);
      }
    } catch (err) {
      setError(friendlyUploadError(err instanceof Error ? err.message : undefined, keyHint));
      setPhase("idle");
    }
  };

  const cancel = () => {
    setPending(null);
    setError(null);
  };

  const isSaving = phase === "saving";
  const edits = pending ? describeResumeEdits(countResumeEdits(pending.current)) : "";

  const dialog = pending ? (
    <AppDialog open onOpenChange={(open) => !open && cancel()} size="lg" dismissible={!isSaving}>
      <AppDialogHeader
        icon={<AlertTriangle className="size-4.5" />}
        tone="warning"
        title="Replace your resume?"
        description={`Here's what we read from ${fileName}.`}
      />
      <AppDialogBody className="space-y-4">
        <div className="space-y-1 rounded-2xl border border-warning-border bg-warning-soft p-4 text-xs text-warning-soft-foreground">
          <p className="text-sm font-semibold">Your current resume will be cleared</p>
          <p>
            This one replaces it{edits ? `, including your ${edits}` : ""}. This can&apos;t be undone.
          </p>
          {hasUnsavedEdits && <p>Your unsaved changes to the resume text will be discarded too.</p>}
          <p>Your tailoring settings and design styles stay.</p>
        </div>
        {error && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {error}
          </p>
        )}
        <ResumeOutline resume={pending.resume} />
      </AppDialogBody>
      <AppDialogFooter>
        <button
          type="button"
          disabled={isSaving}
          onClick={cancel}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
        >
          Keep current
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void save(pending, true)}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-warning px-4 text-xs font-semibold text-warning-foreground shadow-xs transition-colors hover:bg-warning/90 disabled:opacity-60 cursor-pointer"
        >
          {isSaving && <Loader2 className="size-3.5 animate-spin" />}
          Replace
        </button>
      </AppDialogFooter>
    </AppDialog>
  ) : null;

  return {
    upload,
    dialog,
    fileName,
    /** The upload's error, unless the dialog is showing it. */
    error: pending ? null : error,
    /** Reading, or saving without a dialog in front. */
    isUploading: phase !== "idle" && !pending,
  };
}
