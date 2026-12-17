"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Banknote,
  BuildingIcon,
  ChevronRight,
  ExternalLink,
  MapPin,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import MarkdownRenderer from "./MarkdownRenderer";
import { toast } from "sonner";
import { OutreachDrawer } from "./OutreachDrawer";
import { InterviewPrepModal } from "./InterviewPrepModal";
import { CompanyIntelModal } from "./CompanyIntelModal";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { Job } from "@/types";
import { useCoverLetter, useHasCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import ApplySteps from "./details/ApplySteps";
import MatchCard from "./details/MatchCard";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { emitHabitChanged, type HabitSnapshot } from "@/lib/habit-events";

interface JobDetailsClientProps {
  initialJob: Job;
}

export default function JobDetailsClient({
  initialJob,
}: JobDetailsClientProps) {
  const [job, setJob] = useState<Job>(initialJob);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isUpdatingInterest, setIsUpdatingInterest] = useState(false);
  const [isGeneratingResume, setIsGeneratingResume] = useState(false);
  const [isRescoring, setIsRescoring] = useState(false);
  const [isOutreachOpen, setIsOutreachOpen] = useState(false);
  const [isInterviewPrepOpen, setIsInterviewPrepOpen] = useState(false);
  const [isCompanyIntelOpen, setIsCompanyIntelOpen] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = searchParams.get("source");
  const { markJobMutated } = useRealtimeJobs();

  const handleBack = () => {
    if (source) {
      router.push(source);
    } else if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/jobs/top-matches");
    }
  };

  const backLabel = useMemo(() => {
    if (!source) return "Back";
    if (source.includes("/applied")) return "Back to Applications";
    if (
      source.includes("/jobs/new") ||
      source.includes("/jobs/top-matches") ||
      source.includes("/jobs/tailored")
    ) {
      return "Back to Jobs";
    }
    return "Back";
  }, [source]);

  const hasCustomResume = Boolean(
    job.customized_resume_id ||
    job.resume_link ||
    job.customized_resumes?.resume_link
  );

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
    const params = new URLSearchParams(searchParams.toString());
    const sourceParam = searchParams.get("source");
    if (!sourceParam) {
      params.set("source", `/jobs/${job_id}`);
    }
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
      const res = await fetch(`/api/jobs/${job.job_id}/customize-resume`, {
        method: "POST",
      });
      markJobMutated(job.job_id);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.details || "Failed to customize resume");
      }
      setJob((prev) => ({
        ...prev,
        customized_resume_id: data.customized_resume_id,
        resume_link: data.resume_link,
        customized_resumes: {
          id: data.customized_resume_id,
          resume_link: data.resume_link,
        } as any,
        resume_score: data.resume_score ?? prev.resume_score,
        resume_score_stage: data.resume_score_stage ?? prev.resume_score_stage,
        dream_score: data.dream_score !== undefined ? data.dream_score : prev.dream_score,
        total_score: data.total_score !== undefined ? data.total_score : prev.total_score,
        score_breakdown: data.score_breakdown ?? prev.score_breakdown,
      }));
      toast.success("Resume tailored", { description: "Open it to review, then apply." });
      router.refresh();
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
        description: "Scored again with the latest company info.",
      });
      router.refresh();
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
    const currentDate = new Date().toISOString();
    try {
      const response = await fetch(`/api/jobs/${job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "applied",
          application_date: currentDate,
        }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || `HTTP error! status: ${response.status}`);
      }
      const updatedJob: Job = await response.json();
      setJob((prev) => ({ ...prev, ...updatedJob }));
      // Refresh the navbar's daily goal ring and say how today is going.
      let progress: string | undefined;
      try {
        const habitRes = await fetch("/api/home/habit");
        if (habitRes.ok) {
          const habit: HabitSnapshot = await habitRes.json();
          emitHabitChanged(habit);
          progress =
            habit.appliedTodayCount >= habit.dailyApplyGoal
              ? `That's ${habit.appliedTodayCount} today. Daily goal done!`
              : `${habit.appliedTodayCount} of ${habit.dailyApplyGoal} for today's goal.`;
        }
      } catch {
        // The navbar refreshes on its own later.
      }
      toast.success("Marked as applied", {
        description: progress,
        action: { label: "Undo", onClick: () => handleUndoApplied(updatedJob) },
        duration: 8000,
      });
      router.refresh();
    } catch (error) {
      console.error("Error marking job as applied:", error);
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    } finally {
      setIsUpdating(false);
    }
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
      setJob((prev) => ({ ...prev, is_interested: updatedJob.is_interested }));
      const message =
        finalInterestValue === true
          ? "Marked as interested"
          : finalInterestValue === false
            ? "Hidden from your matches"
            : "Cleared";
      toast.success(message);
      router.refresh();
    } catch (error) {
      console.error("Error setting job interest:", error);
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    } finally {
      setIsUpdatingInterest(false);
    }
  };


  const handleUndoApplied = async (jobToUndo: Job) => {
    markJobMutated(jobToUndo.job_id);
    try {
      const response = await fetch(`/api/jobs/${jobToUndo.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "new",
          application_date: null,
          follow_up_at: null,
          next_event_at: null,
          next_event_label: null,
        }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || `HTTP error! status: ${response.status}`);
      }
      setJob((prev) => ({ ...prev, status: "new", application_date: "" }));
      toast.success("Undone", { description: "The job is back in your list." });
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "An unknown error occurred.";
      toast.error(message);
    }
  };

  const getJobListingUrl = (currentJob: Job): string => {
    if (currentJob.application_url && currentJob.application_url.startsWith("http")) {
      return currentJob.application_url;
    }
    if (currentJob.provider === "careers_future") {
      return `https://www.mycareersfuture.gov.sg/job/${currentJob.job_id}`;
    }
    if (currentJob.provider === "remote_ok") {
      return `https://remoteok.com/remote-jobs/${currentJob.job_id}`;
    }
    return `https://www.linkedin.com/jobs/view/${currentJob.job_id}`;
  };

  const jobLink = getJobListingUrl(job);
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

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col px-1 sm:px-3">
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
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className={`flex size-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br text-sm font-bold ${getCompanyAvatarClass(job.company)}`}
              aria-hidden
            >
              {getCompanyInitials(job.company)}
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold leading-tight tracking-tight text-foreground sm:text-2xl">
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
                {job.provider === "imported" ? providerName : `From ${providerName}`}
                {found && !isNaN(found.getTime())
                  ? ` · found ${found.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className={segmentTrack} role="group" aria-label="Your interest">
              <button
                type="button"
                onClick={() => handleSetInterest(true)}
                disabled={isUpdatingInterest}
                aria-pressed={job.is_interested === true}
                className={segmentItem(job.is_interested === true)}
                title="Keep this job near the top"
              >
                <ThumbsUp className={`size-3.5 ${job.is_interested === true ? "fill-primary text-primary" : ""}`} />
                <span className="max-sm:sr-only">Interested</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetInterest(false)}
                disabled={isUpdatingInterest}
                aria-pressed={job.is_interested === false}
                className={segmentItem(job.is_interested === false)}
                title="Hide this job from your matches"
              >
                <ThumbsDown className={`size-3.5 ${job.is_interested === false ? "fill-danger text-danger" : ""}`} />
                <span className="max-sm:sr-only">Not for me</span>
              </button>
            </div>
            <a
              href={jobLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
            >
              Open job post <ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-6 custom-scrollbar">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]" style={{ animation: "var(--animate-card-enter)" }}>
          {/* Sidebar first on phones so the next step is right there */}
          <aside className="min-w-0 space-y-4 lg:order-2">
            <ApplySteps
              job={job}
              jobLink={jobLink}
              hasResume={hasCustomResume}
              hasCoverLetter={hasCoverLetter}
              isTailoring={isGeneratingResume}
              isMarking={isUpdating}
              onTailor={handleGenerateCustomResume}
              onViewResume={() =>
                handleViewResume(job.job_id, job.customized_resume_id || (job.customized_resumes as { id?: string } | null)?.id)
              }
              onCoverLetter={() => openCoverLetter(job)}
              onMarkApplied={handleMarkAsApplied}
            />
            <MatchCard
              job={job}
              isRescoring={isRescoring}
              onRescore={handleRescore}
              onOpenCompany={() => setIsCompanyIntelOpen(true)}
            />
            <section className="rounded-2xl border border-border/70 bg-card p-2 shadow-xs">
              <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
                More help
              </p>
              <ToolRow
                icon={<Send className="size-4" />}
                title="Message someone there"
                hint="A short note to a recruiter or team member"
                onClick={() => setIsOutreachOpen(true)}
              />
              <ToolRow
                icon={<Award className="size-4" />}
                title="Prepare for the interview"
                hint="Likely questions and answers from your experience"
                onClick={() => setIsInterviewPrepOpen(true)}
              />
              <ToolRow
                icon={<BuildingIcon className="size-4" />}
                title={`About ${job.company}`}
                hint={rating ? `Rated ${rating.toFixed(1)} by employees · news and reviews` : "News, reviews and what it's like to work there"}
                onClick={() => setIsCompanyIntelOpen(true)}
              />
            </section>
          </aside>

          <article className="min-w-0 rounded-2xl border border-border/70 bg-card p-5 shadow-xs sm:p-7 lg:order-1">
            <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
              About the job
            </h2>
            <div className="prose prose-sm max-w-none leading-relaxed text-foreground-secondary sm:prose-base">
              <MarkdownRenderer content={job.description} />
            </div>
          </article>
        </div>
      </div>

      <OutreachDrawer job={job} isOpen={isOutreachOpen} onClose={() => setIsOutreachOpen(false)} />
      <InterviewPrepModal job={job} isOpen={isInterviewPrepOpen} onClose={() => setIsInterviewPrepOpen(false)} />
      <CompanyIntelModal
        job={job}
        isOpen={isCompanyIntelOpen}
        onClose={() => setIsCompanyIntelOpen(false)}
        onRescore={handleRescore}
        isRescoring={isRescoring}
      />
    </div>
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
