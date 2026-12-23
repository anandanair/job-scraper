"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileCheck2, FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { Job } from "@/types";
import PdfSheet from "@/components/phone/PdfSheet";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { fetchApplyStatus, LostConnectionError, tailorResume, withTailoredResume } from "@/lib/apply/actions";
import { markHomeChanged } from "@/lib/home-refresh";
import { isTailoring, saveApplyProgress, TAILORING_TIMEOUT_MS, type ApplyProgressEntry } from "@/lib/apply/progress";

const CHECK_EVERY_MS = 5_000;
/** A request that dies this fast never reached the computer, so there is nothing to wait for. */
const NEVER_SENT_MS = 3_000;

const action =
  "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold disabled:opacity-50";
const primary = `${action} bg-primary text-primary-foreground active:bg-primary/90`;
const secondary = `${action} border border-border bg-card text-foreground active:bg-muted`;

/**
 * The resume to send with this application. AI writes one only when asked. That can take longer than
 * a phone stays connected, so the start is remembered and this checks until the resume is there.
 */
export default function ResumeCard({
  job,
  onJobChange,
  entry,
  hasApiKey,
  hasBaseResume,
}: {
  job: Job;
  onJobChange: (update: (job: Job) => Job) => void;
  entry: ApplyProgressEntry | null;
  hasApiKey: boolean;
  hasBaseResume: boolean;
}) {
  const [viewing, setViewing] = useState(false);
  const { markJobMutated } = useRealtimeJobs();
  const resumeId = job.customized_resume_id ?? null;
  const since = entry?.tailoringSince ?? null;
  const waiting = !resumeId && since !== null;

  const jobRef = useRef(job);
  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  // While a resume is being made: look for it now and then, and as soon as the phone comes back.
  useEffect(() => {
    if (!waiting || since === null) return;
    let alive = true;
    const { job_id } = jobRef.current;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const [status] = await fetchApplyStatus([job_id]).catch(() => []);
      if (!alive) return;
      if (status?.customized_resume_id) {
        const id = status.customized_resume_id;
        onJobChange((prev) => withTailoredResume(prev, { customized_resume_id: id, resume_link: `/api/customized_resumes/${id}/pdf` }));
        saveApplyProgress(jobRef.current, { tailoringSince: null });
      } else if (Date.now() - since >= TAILORING_TIMEOUT_MS) {
        saveApplyProgress(jobRef.current, { tailoringSince: null });
        toast.error("Your resume didn't come through", { description: "Try again, or use your base resume." });
      }
    };
    void check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting, since, onJobChange]);

  const make = async () => {
    if (isTailoring(entry, Date.now())) return;
    const startedAt = Date.now();
    saveApplyProgress(job, { tailoringSince: startedAt, useBaseResume: false });
    markJobMutated(job.job_id);
    try {
      const data = await tailorResume(job.job_id);
      markJobMutated(job.job_id);
      onJobChange((prev) => withTailoredResume(prev, data));
      markHomeChanged();
      saveApplyProgress(job, { tailoringSince: null });
      toast.success("Your resume is ready");
    } catch (err) {
      // Your computer is most likely still writing it: keep checking.
      if (err instanceof LostConnectionError && Date.now() - startedAt > NEVER_SENT_MS) return;
      saveApplyProgress(job, { tailoringSince: null });
      toast.error("Couldn't make the resume", { description: err instanceof Error ? err.message : undefined });
    }
  };

  const usingBase = !resumeId && !waiting && Boolean(entry?.useBaseResume);
  const pdf = resumeId ? `/api/customized_resumes/${resumeId}/pdf` : usingBase ? "/api/base-resume/pdf" : null;

  let title = "Which resume do you want to send?";
  let note: string | null = hasApiKey
    ? "One made for this job takes a minute or two."
    : "To have one made for this job, add an AI key in Settings on your computer.";
  let icon = <FileText className="size-5" aria-hidden />;
  if (resumeId) {
    title = "Resume made for this job";
    note = null;
    icon = <FileCheck2 className="size-5" aria-hidden />;
  } else if (waiting) {
    title = "Making your resume";
    note = "Keep going with the rest, or leave and come back. It'll be here.";
    icon = <Loader2 className="size-5 animate-spin" aria-hidden />;
  } else if (usingBase) {
    title = "Your base resume";
    note = null;
  }

  return (
    <section aria-label="Resume" className="mx-4 mt-4 rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
            resumeId ? "bg-success-soft text-success" : "bg-primary-soft text-primary"
          }`}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1 self-center" aria-live="polite">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-muted-foreground text-pretty">{note}</p>}
        </div>
      </div>

      {pdf ? (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setViewing(true)} className={secondary}>
            <Eye className="size-4" aria-hidden /> View
          </button>
          <a href={`${pdf}?download=true`} download className={primary}>
            <Download className="size-4" aria-hidden /> Save PDF
          </a>
        </div>
      ) : (
        !waiting && (
          <div className="mt-3 flex flex-col gap-2">
            <button type="button" onClick={make} disabled={!hasApiKey || !hasBaseResume} className={`${primary} flex-none`}>
              <Sparkles className="size-4" aria-hidden /> Make resume for this
            </button>
            <button
              type="button"
              onClick={() => saveApplyProgress(job, { useBaseResume: true })}
              disabled={!hasBaseResume}
              className={`${secondary} flex-none`}
            >
              Use my base resume
            </button>
          </div>
        )
      )}
      {usingBase && hasApiKey && (
        <button type="button" onClick={make} className="mt-1 h-11 w-full text-sm font-semibold text-primary">
          Make one for this job instead
        </button>
      )}

      <PdfSheet url={viewing ? pdf : null} title={title} onClose={() => setViewing(false)} />
    </section>
  );
}
