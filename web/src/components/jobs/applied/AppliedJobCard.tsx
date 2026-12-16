"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  ChevronDown,
  ExternalLink,
  FileText,
  Info,
  Mail,
  MapPin,
  Undo2,
} from "lucide-react";
import { Job } from "@/types";
import {
  APPLIED_STATUS_META,
  AppliedStatus,
  formatAppliedAgo,
  formatDateTime,
  getCompanyAvatarClass,
  getCompanyInitials,
  getEventUrgency,
  getFollowUpState,
  getStatusMeta,
  jobPostingUrl,
  needsFollowUp,
} from "@/lib/applied-status";
import { iconPill, popoverPanel, useDismiss } from "@/components/shared/surfaces";
import StatusTimeline from "./StatusTimeline";
import NotesEditor from "./NotesEditor";

interface AppliedJobCardProps {
  job: Job;
  isUpdating: boolean;
  followUpThresholdDays: number;
  onStatusChange: (
    job: Job,
    payload: {
      status: AppliedStatus;
      next_event_at: string | null;
      next_event_label: string | null;
      follow_up_at: string | null;
      note: string;
    }
  ) => Promise<void>;
  onQuickFollowUp: (job: Job, days: number) => Promise<void>;
  onSaveNotes: (jobId: string, notes: string) => Promise<void>;
  /** Opens the contextual status-change modal for this job */
  onOpenStatusModal: (job: Job, status: AppliedStatus) => void;
  /**
   * Reverts the job's status. When `toStatus` is omitted, restores the
   * previous status from the history timeline; falls back to "new".
   */
  onUndo: (job: Job, toStatus?: string) => void;
}

const EVENT_URGENCY_TEXT: Record<string, string> = {
  past: "text-muted-foreground",
  today: "text-danger",
  soon: "text-warning-soft-foreground",
  later: "text-violet-soft-foreground",
};

const linkPill =
  "inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer";

/** One application in the Applied list: a calm row that expands for notes, timeline and links. */
export default function AppliedJobCard({
  job,
  isUpdating,
  followUpThresholdDays,
  onQuickFollowUp,
  onSaveNotes,
  onOpenStatusModal,
  onUndo,
}: AppliedJobCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const meta = getStatusMeta(job.status);
  const followUpState = getFollowUpState(job);
  const showFollowUpHint = needsFollowUp(job, followUpThresholdDays);
  const eventUrgency = getEventUrgency(job.next_event_at);
  const hasHistory = (job.status_history?.length ?? 0) > 0;
  const score = job.resume_score;

  const followUpText =
    followUpState === "overdue"
      ? "Follow-up overdue"
      : followUpState === "due"
        ? "Follow up today"
        : followUpState === "upcoming" && job.follow_up_at
          ? `Follow up ${formatDateTime(job.follow_up_at)}`
          : showFollowUpHint
            ? "Time to follow up"
            : null;
  const followUpUrgent = showFollowUpHint || followUpState === "overdue" || followUpState === "due";

  return (
    <li className="border-b border-border/60 last:border-b-0">
      <div className="flex items-start gap-3 px-4 py-3.5 sm:items-center sm:gap-4 sm:px-5">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-xs font-bold ${getCompanyAvatarClass(
            job.company
          )}`}
        >
          {getCompanyInitials(job.company)}
        </span>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="block max-w-full text-left cursor-pointer"
            aria-expanded={isExpanded}
          >
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground hover:text-primary sm:truncate sm:text-[15px]">
              {job.job_title}
            </h3>
          </button>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground-secondary">{job.company}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-foreground-secondary sm:hidden">
              <span className={`size-1.5 rounded-full ${meta.dotClass}`} />
              {meta.label}
            </span>
            {job.location && (
              <span className="hidden items-center gap-1 sm:inline-flex">
                <MapPin className="size-3.5 text-subtle-foreground" />
                {job.location}
              </span>
            )}
            <span>{formatAppliedAgo(job)}</span>
            {typeof score === "number" && (
              <span
                className={`font-semibold tabular-nums ${
                  score >= 70 ? "text-success" : score >= 50 ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {score}% match
              </span>
            )}
          </div>

          {(job.next_event_at || followUpText) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
              {job.next_event_at && (
                <span className={`inline-flex items-center gap-1.5 ${EVENT_URGENCY_TEXT[eventUrgency ?? "later"]}`}>
                  <CalendarClock className="size-3.5" />
                  {job.next_event_label || "Interview"} · {formatDateTime(job.next_event_at)}
                </span>
              )}
              {followUpText && (
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    followUpUrgent ? "text-warning-soft-foreground" : "text-info-soft-foreground"
                  }`}
                >
                  {followUpUrgent ? <AlertTriangle className="size-3.5" /> : <Bell className="size-3.5" />}
                  {followUpText}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <StatusMenu
            job={job}
            isUpdating={isUpdating}
            onSelect={(status) => onOpenStatusModal(job, status)}
          />
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? "Hide details" : "Show details"}
            title={isExpanded ? "Hide details" : "Notes, timeline and links"}
            className={`${iconPill} size-8`}
          >
            <ChevronDown
              className={`size-4 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {isExpanded && (
        <div
          style={{ animation: "var(--animate-card-enter)" }}
          className="space-y-3 border-t border-border/60 bg-muted/30 px-4 py-4 sm:pl-[4.75rem] sm:pr-5"
        >
          <NotesEditor jobId={job.job_id} initialNotes={job.notes || ""} onSave={onSaveNotes} />
          {hasHistory ? (
            <StatusTimeline history={job.status_history || []} />
          ) : (
            <p className="text-xs text-subtle-foreground">Status changes will show up here as a timeline.</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Link href={`/jobs/${job.job_id}?source=/jobs/applied`} className={linkPill}>
              <Info className="size-3.5" />
              Job details
            </Link>
            <a href={jobPostingUrl(job)} target="_blank" rel="noopener noreferrer" className={linkPill}>
              <ExternalLink className="size-3.5" />
              Original posting
            </a>
            {job.customized_resume_id && (
              <Link
                href={`/jobs/${job.job_id}/resumes/${job.customized_resume_id}?source=/jobs/applied`}
                className={linkPill}
              >
                <FileText className="size-3.5 text-success" />
                Resume
              </Link>
            )}
            <Link href={`/jobs/${job.job_id}/cover-letter?source=/jobs/applied`} className={linkPill}>
              <Mail className="size-3.5 text-purple" />
              Cover letter
            </Link>
            {job.status === "applied" && !job.follow_up_at && (
              <button
                type="button"
                onClick={() => onQuickFollowUp(job, 7)}
                disabled={isUpdating}
                className={linkPill}
              >
                <Bell className="size-3.5 text-warning" />
                Remind me in 7 days
              </button>
            )}
            <button
              type="button"
              onClick={() => onUndo(job, job.status_history?.length ? undefined : "new")}
              disabled={isUpdating}
              title="Undo this application. The job goes back to where it was."
              className={`${linkPill} hover:border-danger-border hover:bg-danger-soft hover:text-danger-soft-foreground`}
            >
              <Undo2 className="size-3.5" />
              Undo application
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Status pill that opens a "Move to" menu. The menu floats (fixed) so the scrolling list never clips it. */
function StatusMenu({
  job,
  isUpdating,
  onSelect,
}: {
  job: Job;
  isUpdating: boolean;
  onSelect: (status: AppliedStatus) => void;
}) {
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setPos(null), []);
  const open = pos !== null;
  useDismiss(ref, open, close);

  // Close when the list scrolls or the window resizes (the menu is anchored to the button).
  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (open) return close();
    const rect = e.currentTarget.getBoundingClientRect();
    const right = window.innerWidth - rect.right;
    const MENU_HEIGHT = 170;
    setPos(
      rect.bottom + MENU_HEIGHT + 8 > window.innerHeight
        ? { position: "fixed", right, bottom: window.innerHeight - rect.top + 6 }
        : { position: "fixed", right, top: rect.bottom + 6 }
    );
  };

  const meta = getStatusMeta(job.status);

  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={toggle}
        disabled={isUpdating}
        aria-expanded={open}
        aria-label={`Status: ${meta.label}. Change status`}
        title="Change status"
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${meta.pillClass} hover:brightness-95`}
      >
        <span className={`size-2 rounded-full ${meta.dotClass}`} />
        <span className="max-sm:hidden">{isUpdating ? "Saving..." : meta.label}</span>
        <ChevronDown className="size-3 opacity-70" />
      </button>
      {pos && (
        <div
          style={{ ...pos, animation: "var(--animate-pop-in)" }}
          className={`${popoverPanel} z-50 w-48 overflow-hidden py-1`}
        >
          <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
            Move to
          </p>
          {(Object.keys(APPLIED_STATUS_META) as AppliedStatus[])
            .filter((key) => key !== job.status)
            .map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  close();
                  onSelect(key);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-foreground-secondary transition-colors hover:bg-muted cursor-pointer"
              >
                <span className={`size-2 rounded-full ${APPLIED_STATUS_META[key].dotClass}`} />
                {APPLIED_STATUS_META[key].label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
