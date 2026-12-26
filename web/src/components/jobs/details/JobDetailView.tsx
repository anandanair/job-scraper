"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Banknote,
  BuildingIcon,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  FileCheck2,
  Mail,
  Maximize2,
  MapPin,
  RefreshCw,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import MarkdownRenderer from "../MarkdownRenderer";
import { toast } from "sonner";
import { OutreachDrawer } from "../OutreachDrawer";
import { InterviewPrepModal } from "../InterviewPrepModal";
import { CompanyIntelModal } from "../CompanyIntelModal";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { Job } from "@/types";
import { useCoverLetter, useHasCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import ApplySteps from "./ApplySteps";
import MatchCard from "./MatchCard";
import MoveCard from "../MoveCard";
import { useMoveJob } from "../useMoveJob";
import { isMaybe } from "@/lib/jobs/maybe";
import { listOf } from "@/lib/jobs/lists";
import { useExplanation } from "./useExplanation";
import { useResumeStatus } from "./useResumeStatus";
import PhoneJobView from "@/components/phone/job/PhoneJobView";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { APPLIED_STATUSES, getCompanyAvatarClass, getCompanyInitials, type AppliedStatus } from "@/lib/applied-status";
import { useTellUsWhy } from "@/components/jobs/pass/PassReasonDialog";
import { emitHabitChanged } from "@/lib/habit-events";
import { markJobApplied, recordApply, tailorResume, undoJobApplied, withTailoredResume } from "@/lib/apply/actions";
import { setGoneFromList, updateRememberedJob } from "@/lib/jobs-list-memory";
import { jobFormUrl } from "@/lib/apply/job-link";

export interface JobDetailViewProps {
  initialJob: Job;
  /** "page" = the full /jobs/[id] page; "pane" = the right side of the Jobs list. */
  variant?: "page" | "pane";
  /** Pane only: the job was marked applied / passed on (the list removes it). */
  onApplied?: (job: Job) => void;
  onPassed?: (job: Job) => void;
  /** Pane only: the job went to another list, or back with Undo. */
  onMoved?: (job: Job) => void;
  /** Pane only: an Undo brought the job back. */
  onRestored?: (job: Job) => void;
  /** Pane only: the job changed (tailored, rescored, interest...). */
  onJobChange?: (job: Job) => void;
}

/** Job details: header, apply checklist, match card, more help and the description. */
export default function JobDetailView({
  initialJob,
  variant = "page",
  onApplied,
  onPassed,
  onMoved,
  onRestored,
  onJobChange,
}: JobDetailViewProps) {
  const isPane = variant === "pane";
  const [job, setJob] = useState<Job>(initialJob);
  // Tell the list about changes (skip the first render).
  const onJobChangeRef = useRef(onJobChange);
  onJobChangeRef.current = onJobChange;
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    onJobChangeRef.current?.(job);
    updateRememberedJob(job.job_id, job);
  }, [job]);
  const explanation = useExplanation(job, (score_breakdown) => setJob((prev) => ({ ...prev, score_breakdown })));
  // The list keeps itself in sync, so only the full page reloads server data.
  const refreshPage = () => {
    if (!isPane) router.refresh();
  };
  const [isUpdating, setIsUpdating] = useState(false);
  const [isUpdatingInterest, setIsUpdatingInterest] = useState(false);
  const tellUsWhy = useTellUsWhy();
  const [isGeneratingResume, setIsGeneratingResume] = useState(false);
  const resumeStage = useResumeStatus(job, isUpdatingInterest, (resume) => {
    setJob((prev) => withTailoredResume(prev, resume));
    toast.success("Your resume is ready", { description: `${job.job_title} at ${job.company}` });
    refreshPage();
  });
  const [isRescoring, setIsRescoring] = useState(false);
  const [isOutreachOpen, setIsOutreachOpen] = useState(false);
  const [isInterviewPrepOpen, setIsInterviewPrepOpen] = useState(false);
  const [isCompanyIntelOpen, setIsCompanyIntelOpen] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = searchParams.get("source");
  const { markJobMutated } = useRealtimeJobs();
  const { move, moving, announce } = useMoveJob((moved) => {
    setJob(moved);
    onMoved?.(moved);
    refreshPage();
  });

  const handleBack = () => {
    if (source) {
      router.push(source);
    } else if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/jobs/matches");
    }
  };

  const backLabel = useMemo(() => {
    if (!source) return "Back";
    if (source.includes("/applied")) return "Back to Applications";
    if (/\/jobs\/(matches|interested|maybe|tailored)/.test(source)) return "Back to Jobs";
    return "Back";
  }, [source]);

  const hasCustomResume = Boolean(
    job.customized_resume_id ||
    job.resume_link ||
    job.customized_resumes?.resume_link
  );

  const tailoredResumeId =
    job.customized_resume_id || (job.customized_resumes as { id?: string } | null)?.id || null;

  const { openCoverLetter } = useCoverLetter();

  // ?coverLetter=1 (old cover letter links) opens the panel straight away.
  const wantsCoverLetter = searchParams.get("coverLetter") === "1";
  useEffect(() => {
    if (!wantsCoverLetter) return;
    openCoverLetter(job);
    const url = new URL(window.location.href);
    url.searchParams.delete("coverLetter");
    window.history.replaceState(null, "", url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsCoverLetter]);
  const hasCoverLetter = useHasCoverLetter(
    job.job_id,
    Boolean(Array.isArray(job.cover_letters) ? job.cover_letters.length > 0 : job.cover_letters?.id),
  );

  const handleViewResume = (
    job_id: string,
    resume_id: string | null | undefined
  ) => {
    const params = new URLSearchParams();
    const sourceParam = searchParams.get("source");
    params.set(
      "source",
      isPane ? `${window.location.pathname}${window.location.search}` : sourceParam || `/jobs/${job_id}`,
    );
    router.push(`/jobs/${job_id}/resumes/${resume_id}?${params.toString()}`);
  };

  const handleGenerateCustomResume = async () => {
    if (job.is_interested === false) {
      toast.error("You passed on this job", { description: "Mark it as Interested to tailor a resume." });
      return;
    }
    setIsGeneratingResume(true);
    markJobMutated(job.job_id);
    try {
      const data = await tailorResume(job.job_id);
      markJobMutated(job.job_id);
      setJob((prev) => withTailoredResume(prev, data));
      toast.success("Resume tailored", {
        description: job.is_interested ? "Open it to review, then apply." : "Open it to review, then apply. The job is in Interested now.",
      });
      refreshPage();
    } catch (err: any) {
      console.error("Error generating resume:", err);
      toast.error(err.message);
    } finally {
      setIsGeneratingResume(false);
    }
  };

  const handleRescore = async () => {
    setIsRescoring(true);
    markJobMutated(job.job_id);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/rescore`, {
        method: "POST",
      });
      markJobMutated(job.job_id);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.details || "Failed to rescore job");
      }
      setJob((prev) => ({
        ...prev,
        resume_score: data.resume_score,
        dream_score: data.dream_score,
        total_score: data.total_score,
        score_breakdown: data.score_breakdown,
        resume_score_stage: data.resume_score_stage,
      }));
      toast.success(`Match score: ${data.total_score ?? data.resume_score}%`, {
        description: "Checked again against your resume and plan.",
      });
      refreshPage();
    } catch (err: any) {
      console.error("Error rescoring job:", err);
      toast.error(err.message);
    } finally {
      setIsRescoring(false);
    }
  };

  const handleMarkAsApplied = async () => {
    if (job.status === "applied") return;
    setIsUpdating(true);
    markJobMutated(job.job_id);
    const previousStatus = job.status;
    try {
      const updatedJob = await markJobApplied(job.job_id);
      setJob((prev) => ({ ...prev, ...updatedJob }));
      // Refresh the navbar's daily goal ring and say how today is going.
      let progress: string | undefined;
      const habit = await recordApply();
      if (habit) {
        emitHabitChanged(habit);
        progress =
          habit.appliedTodayCount >= habit.dailyApplyGoal
            ? `That's ${habit.appliedTodayCount} today. Daily goal done!`
            : `${habit.appliedTodayCount} of ${habit.dailyApplyGoal} for today's goal.`;
      }
      toast.success("Marked as applied", {
        description: progress,
        action: { label: "Undo", onClick: () => handleUndoApplied(updatedJob, previousStatus) },
        duration: 8000,
      });
      setGoneFromList(job.job_id);
      onApplied?.({ ...job, ...updatedJob });
      refreshPage();
    } catch (error) {
      console.error("Error marking job as applied:", error);
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    } finally {
      setIsUpdating(false);
    }
  };

  /** Says which list a job went to after a thumbs up, or after taking it back. */
  const announceInterest = (before: Job, { title, description, see }: { title: string; description?: string; see?: () => void }) => {
    toast.success(title, {
      description,
      action: {
        label: "Undo",
        onClick: async () => {
          markJobMutated(before.job_id);
          const res = await fetch(`/api/jobs/${before.job_id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_interested: before.is_interested ?? null }),
          }).catch(() => null);
          if (!res?.ok) {
            toast.error("Couldn't undo that. Check your connection and try again.");
            return;
          }
          const back = { ...before, ...((await res.json()) as Job) };
          setGoneFromList(before.job_id, before.is_interested === false);
          updateRememberedJob(before.job_id, back);
          setJob(back);
          onMoved?.(back);
          refreshPage();
        },
      },
      cancel: see && { label: "See it", onClick: see },
      duration: 8000,
    });
  };

  const handleSetInterest = async (newInterestValue: boolean | null) => {
    setIsUpdatingInterest(true);
    markJobMutated(job.job_id);
    let finalInterestValue: boolean | null;
    if (job.is_interested === newInterestValue) {
      finalInterestValue = null;
    } else {
      finalInterestValue = newInterestValue;
    }
    // The button answers at once. If it can't be saved, it goes back.
    setJob((prev) => ({ ...prev, is_interested: finalInterestValue }));
    try {
      const response = await fetch(`/api/jobs/${job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_interested: finalInterestValue }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || `HTTP error! status: ${response.status}`);
      }
      const updatedJob: Job = await response.json();
      setGoneFromList(job.job_id, finalInterestValue === false);
      setJob((prev) => ({ ...prev, ...updatedJob }));
      const saved = { ...job, ...updatedJob };
      const list = listOf(saved);
      if (list && list !== listOf(job)) {
        updateRememberedJob(job.job_id, saved);
        onMoved?.(saved);
        const liked = list === "interested";
        const text = {
          title: liked ? "Moved to Interested" : list === "matches" ? "Back in Matches" : "Back in Maybe",
          description: liked && !saved.customized_resume_id ? "You can follow its resume there." : undefined,
          // The pane goes on to the next job. On its own page the job stays open.
          see: liked && isPane ? () => router.push(`/jobs/interested?selectedJobId=${encodeURIComponent(job.job_id)}`) : undefined,
        };
        if (isMaybe(job) && !isMaybe(saved)) announce(job, "list", text);
        else announceInterest(job, text);
        refreshPage();
        return;
      }
      if (isPane && finalInterestValue === false) {
        const passed = { ...job, is_interested: false };
        onPassed?.(passed);
        toast.success("Hidden from your list", {
          action: {
            label: "Undo",
            onClick: async () => {
              const res = await fetch(`/api/jobs/${job.job_id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ is_interested: job.is_interested ?? null }),
              });
              if (res.ok) {
                setGoneFromList(job.job_id, false);
                onRestored?.({ ...job });
              }
              else toast.error("Couldn't undo");
            },
          },
          cancel: tellUsWhy(job),
          duration: 8000,
        });
        return;
      }
      const message =
        finalInterestValue === true
          ? "Marked as interested"
          : finalInterestValue === false
            ? "Hidden from your matches"
            : "Cleared";
      toast.success(message);
      refreshPage();
    } catch (error) {
      setJob((prev) => ({ ...prev, is_interested: job.is_interested }));
      console.error("Error setting job interest:", error);
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    } finally {
      setIsUpdatingInterest(false);
    }
  };


  const handleUndoApplied = async (jobToUndo: Job, previousStatus: Job["status"]) => {
    markJobMutated(jobToUndo.job_id);
    try {
      const { status } = await undoJobApplied(jobToUndo.job_id, previousStatus);
      setGoneFromList(job.job_id, false);
      setJob((prev) => ({ ...prev, status, application_date: "" }));
      onRestored?.({ ...jobToUndo, status, application_date: "" });
      toast.success("Undone", { description: "The job is back in your list." });
      refreshPage();
    } catch (error) {
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    }
  };

  const jobLink = jobFormUrl(job);
  const providerName =
    job.provider === "careers_future"
      ? "MyCareersFuture"
      : job.provider === "remote_ok"
        ? "RemoteOK"
        : job.provider === "linkedin" || !job.provider
          ? "LinkedIn"
          : job.provider === "imported"
            ? "Added by you"
            : "Company site";
  const found = job.scraped_at ? new Date(job.scraped_at) : null;
  const salary =
    job.salary_min || job.salary_max
      ? `${job.salary_currency || "USD"} ${[job.salary_min, job.salary_max]
          .filter(Boolean)
          .map((n) => Number(n).toLocaleString())
          .join(" – ")} / ${job.salary_period || "mo"}`
      : null;
  const rating = job.score_breakdown?.company_intel?.glassdoor_rating;
  // Some sources store "Not specified" instead of leaving a field empty.
  const real = (v: string | null | undefined) => (v && !/^not (specified|applicable)$/i.test(v.trim()) ? v : null);

  const foundLine =
    (job.provider === "imported" ? providerName : `From ${providerName}`) +
    (found && !isNaN(found.getTime())
      ? ` · found ${found.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : "");

  const titleBlock = (
    <div className="flex min-w-0 items-start gap-3.5">
      <span
        className={`flex shrink-0 items-center justify-center rounded-2xl bg-linear-to-br font-bold ${
          isPane ? "size-10 text-xs" : "size-12 text-sm"
        } ${getCompanyAvatarClass(job.company)}`}
        aria-hidden
      >
        {getCompanyInitials(job.company)}
      </span>
      <div className="min-w-0">
        <h1
          className={`font-bold leading-tight tracking-tight text-foreground ${
            isPane ? "text-lg" : "text-xl sm:text-2xl"
          }`}
        >
          {job.job_title}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setIsCompanyIntelOpen(true)}
            className="inline-flex items-center gap-1 font-semibold text-foreground hover:underline cursor-pointer"
            title="About this company"
          >
            {job.company}
            {rating ? (
              <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground">
                <Star className="size-3 fill-streak text-streak" />
                {rating.toFixed(1)}
              </span>
            ) : null}
          </button>
          {real(job.location) && <Chip icon={<MapPin className="size-3" />}>{job.location}</Chip>}
          {real(job.workplace_type) && <Chip className="capitalize">{job.workplace_type}</Chip>}
          {real(job.level) && <Chip>{job.level}</Chip>}
          {salary && (
            <Chip icon={<Banknote className="size-3 text-success" />} className="text-foreground-secondary">
              {salary}
            </Chip>
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-subtle-foreground">
          {foundLine}
        </p>
      </div>
    </div>
  );

  const interestSwitch = (
    <div className={segmentTrack} role="group" aria-label="Your interest">
      <button
        type="button"
        onClick={() => handleSetInterest(true)}
        disabled={isUpdatingInterest}
        aria-pressed={job.is_interested === true}
        className={segmentItem(job.is_interested === true)}
        title="Interested: move this job there and write its resume"
      >
        <ThumbsUp className={`size-3.5 ${job.is_interested === true ? "fill-primary text-primary" : ""}`} />
        <span className={isPane ? "sr-only" : "max-sm:sr-only"}>Interested</span>
      </button>
      <button
        type="button"
        onClick={() => handleSetInterest(false)}
        disabled={isUpdatingInterest}
        aria-pressed={job.is_interested === false}
        className={segmentItem(job.is_interested === false)}
        title="Not for me: hide this job"
      >
        <ThumbsDown className={`size-3.5 ${job.is_interested === false ? "fill-danger text-danger" : ""}`} />
        <span className={isPane ? "sr-only" : "max-sm:sr-only"}>Not for me</span>
      </button>
    </div>
  );

  const openPost = (
    <a
      href={jobLink}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
    >
      Open job post <ExternalLink className="size-3.5" />
    </a>
  );

  const applySteps = (
    <ApplySteps
      job={job}
      jobLink={jobLink}
      hasResume={hasCustomResume}
      hasCoverLetter={hasCoverLetter}
      isTailoring={isGeneratingResume}
      resumeStage={resumeStage}
      isMarking={isUpdating}
      onTailor={handleGenerateCustomResume}
      onViewResume={() =>
        handleViewResume(job.job_id, job.customized_resume_id || (job.customized_resumes as { id?: string } | null)?.id)
      }
      resumeDownloadUrl={tailoredResumeId ? `/api/customized_resumes/${encodeURIComponent(tailoredResumeId)}/pdf?download=true` : null}
      onCoverLetter={() => openCoverLetter(job)}
      onMarkApplied={handleMarkAsApplied}
    />
  );

  const matchCard = (
    <MatchCard
      job={job}
      explanation={explanation}
      isRescoring={isRescoring}
      onRescore={handleRescore}
      onOpenCompany={() => setIsCompanyIntelOpen(true)}
    />
  );

  const moveCard = <MoveCard job={job} moving={moving} onMove={(to) => void move(job, to)} />;
  const canMoveToMaybe = !isMaybe(job) && job.is_interested !== false && !APPLIED_STATUSES.includes(job.status as AppliedStatus);

  const tools = [
    {
      icon: <Send className="size-4" />,
      title: "Message someone there",
      short: "Message",
      hint: "A short note to a recruiter or team member",
      onClick: () => setIsOutreachOpen(true),
    },
    {
      icon: <Award className="size-4" />,
      title: "Prepare for the interview",
      short: "Interview prep",
      hint: "Likely questions and answers from your experience",
      onClick: () => setIsInterviewPrepOpen(true),
    },
    {
      icon: <BuildingIcon className="size-4" />,
      title: "Research this company",
      short: "Research company",
      hint: rating ? `Rated ${rating.toFixed(1)} by employees · news and reviews` : "News, reviews and what it's like to work there",
      onClick: () => setIsCompanyIntelOpen(true),
    },
    ...(canMoveToMaybe
      ? [
          {
            icon: <CircleHelp className="size-4" />,
            title: "Move to Maybe",
            short: "Maybe",
            hint: "Keep it apart from your matches for two weeks",
            onClick: () => void move(job, "maybe"),
          },
        ]
      : []),
  ];

  const description = (
    <article className={`min-w-0 rounded-2xl border border-border/70 bg-card shadow-xs ${isPane ? "p-5" : "p-5 sm:p-7 lg:order-1"}`}>
      <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">About the job</h2>
      <div className={`prose max-w-none leading-relaxed text-foreground-secondary ${isPane ? "prose-sm" : "prose-sm sm:prose-base"}`}>
        <MarkdownRenderer content={job.description} />
      </div>
    </article>
  );

  const modals = (
    <>
      <OutreachDrawer job={job} isOpen={isOutreachOpen} onClose={() => setIsOutreachOpen(false)} />
      <InterviewPrepModal job={job} isOpen={isInterviewPrepOpen} onClose={() => setIsInterviewPrepOpen(false)} />
      <CompanyIntelModal
        job={job}
        isOpen={isCompanyIntelOpen}
        onClose={() => setIsCompanyIntelOpen(false)}
      />
    </>
  );

  if (isPane) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-border/70 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            {titleBlock}
            <button
              type="button"
              onClick={() =>
                router.push(
                  `/jobs/${job.job_id}?source=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`,
                )
              }
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
              title="Open full page"
              aria-label="Open full page"
            >
              <Maximize2 className="size-3.5" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {openPost}
            {interestSwitch}
            <div className="ml-auto flex items-center gap-1">
              {tools.map((t) => (
                <button
                  key={t.short}
                  type="button"
                  onClick={t.onClick}
                  title={t.title}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                >
                  {t.icon}
                  <span className="hidden 2xl:inline">{t.short}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar bg-muted/30 p-4">
          <div className="space-y-4" key={job.job_id} style={{ animation: "var(--animate-card-enter)" }}>
            {moveCard}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {applySteps}
              {matchCard}
            </div>
            {description}
          </div>
        </div>
        {modals}
      </div>
    );
  }

  const phoneTools = [
    ...(tailoredResumeId
      ? [
          {
            icon: <FileCheck2 className="size-4" />,
            title: "Your resume for this job",
            hint: "Read it before you send it",
            onClick: () => handleViewResume(job.job_id, tailoredResumeId),
          },
        ]
      : []),
    {
      icon: <Mail className="size-4" />,
      title: "Cover letter",
      hint: hasCoverLetter ? "Written and saved" : "Write one for this job",
      onClick: () => openCoverLetter(job),
    },
    ...tools,
    {
      icon: <RefreshCw className="size-4" />,
      title: job.total_score == null && job.resume_score == null ? "Score this job" : "Score it again",
      hint: "How well it fits your resume and plan",
      onClick: handleRescore,
      busy: isRescoring,
    },
  ];

  return (
    <>
      <PhoneJobView
        job={job}
        jobLink={jobLink}
        salary={salary}
        foundLine={foundLine}
        tools={phoneTools}
        explanation={explanation}
        resumeStage={resumeStage}
        savingInterest={isUpdatingInterest}
        moveCard={<MoveCard job={job} moving={moving} onMove={(to) => void move(job, to)} large />}
        onToggleKeep={() => handleSetInterest(true)}
      />
      <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col px-1 max-md:hidden sm:px-3">
        {/* Header (fixed; only the content below scrolls) */}
        <header className="shrink-0 pb-4">
          <button
            type="button"
            onClick={handleBack}
            className="mb-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            {backLabel}
          </button>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            {titleBlock}
            <div className="flex shrink-0 items-center gap-2">
              {interestSwitch}
              {openPost}
            </div>
          </div>
        </header>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-6 custom-scrollbar">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]" style={{ animation: "var(--animate-card-enter)" }}>
            {/* Sidebar first on phones so the next step is right there */}
            <aside className="min-w-0 space-y-4 lg:order-2">
              {moveCard}
              {applySteps}
              {matchCard}
              <section className="rounded-2xl border border-border/70 bg-card p-2 shadow-xs">
                <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
                  More help
                </p>
                {tools.map((t) => (
                  <ToolRow key={t.short} icon={t.icon} title={t.title} hint={t.hint} onClick={t.onClick} />
                ))}
              </section>
            </aside>
            {description}
          </div>
        </div>
      </div>
      {modals}
    </>
  );
}

function Chip({
  children,
  icon,
  className = "",
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted-foreground ${className}`}>
      {icon}
      {children}
    </span>
  );
}

function ToolRow({
  icon,
  title,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-muted cursor-pointer"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-raised text-muted-foreground group-hover:text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-subtle-foreground group-hover:text-foreground" />
    </button>
  );
}
