"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { COVER_LETTER_CHANGED, coverLetterOverride } from "@/lib/cover-letter-events";
import type { Job } from "@/types";
import CoverLetterSheet from "./CoverLetterSheet";

export type CoverLetterJob = Pick<Job, "job_id" | "job_title" | "company">;

interface CoverLetterContextValue {
  /** Open the cover letter side panel for a job, from anywhere in the app. */
  openCoverLetter: (job: CoverLetterJob) => void;
}

const CoverLetterContext = createContext<CoverLetterContextValue | null>(null);

export function CoverLetterProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<CoverLetterJob | null>(null);
  const [open, setOpen] = useState(false);

  const openCoverLetter = useCallback((next: CoverLetterJob) => {
    setJob(next);
    setOpen(true);
  }, []);

  const value = useMemo(() => ({ openCoverLetter }), [openCoverLetter]);

  return (
    <CoverLetterContext.Provider value={value}>
      {children}
      {job && <CoverLetterSheet key={job.job_id} job={job} open={open} onOpenChange={setOpen} />}
    </CoverLetterContext.Provider>
  );
}

export function useCoverLetter(): CoverLetterContextValue {
  const ctx = useContext(CoverLetterContext);
  if (!ctx) throw new Error("useCoverLetter must be used inside <CoverLetterProvider>");
  return ctx;
}

/** Whether a job has a cover letter, kept live as letters are written or deleted here. */
export function useHasCoverLetter(jobId: string | undefined, initial: boolean): boolean {
  const [, rerender] = useState(0);
  useEffect(() => {
    const onChange = () => rerender((v) => v + 1);
    window.addEventListener(COVER_LETTER_CHANGED, onChange);
    return () => window.removeEventListener(COVER_LETTER_CHANGED, onChange);
  }, []);
  return (jobId ? coverLetterOverride(jobId) : undefined) ?? initial;
}
