"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import PaginationControls from "./PaginationControls";
import { AlertTriangle, ArrowDown, ArrowUp, Briefcase, Star } from "lucide-react";
import { homeCard, segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { Job } from "@/types";
import {
  APPLIED_STATUS_META,
  APPLIED_STATUSES,
  AppliedStatus,
  formatDateTimeForInput,
} from "@/lib/applied-status";
import AppliedJobCard from "./applied/AppliedJobCard";
import AppliedStatsBar, { FollowUpBanner } from "./applied/AppliedStatsBar";
import StatusChangeModal from "./applied/StatusChangeModal";
import { toast } from "sonner";
import { AppliedStatusCounts } from "@/lib/supabase/queries";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

interface AppliedJobsListProps {
  jobs: Job[];
  currentPage: number;
  totalPages: number;
  totalCount: number;
  statusCounts: AppliedStatusCounts;
  followUpThresholdDays: number;
}

type SortField = "application_date" | "resume_score" | "follow_up_at";

export default function AppliedJobsList({
  jobs,
  currentPage,
  totalPages,
  totalCount,
  statusCounts,
  followUpThresholdDays,
}: AppliedJobsListProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { markJobMutated } = useRealtimeJobs();

  const [updatingJobId, setUpdatingJobId] = useState<string | null>(null);
  const [modalJob, setModalJob] = useState<Job | null>(null);
  const [modalStatus, setModalStatus] = useState<AppliedStatus>("applied");

  const activeStatusFilter = searchParams.get("applicationStatus") || "all";
  const followUpOnly = searchParams.get("followUpOnly") === "true";
  const sortBy = searchParams.get("sortBy");


  const updateSearchParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === "" || value === "all") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      });
      params.delete("page");
      const qs = params.toString();
      router.push(qs ? `?${qs}` : window.location.pathname, { scroll: false });
    },
    [searchParams, router]
  );

  /**
   * Reverts a job's status. When `toStatus` is omitted, restores the previous
   * status from the history timeline (falling back to "new"), resetting
   * tracking fields when leaving the applied pipeline entirely.
   */
  const handleUndoStatus = useCallback(
    async (job: Job, toStatus?: string) => {
      const history = job.status_history ?? [];
      const previousStatus =
        toStatus ??
        (history.length >= 2
          ? history[history.length - 2].to
          : history[0]?.from) ??
        "new";
      setUpdatingJobId(job.job_id);
      markJobMutated(job.job_id);
      try {
        const leavingPipeline = !APPLIED_STATUSES.includes(
          previousStatus as AppliedStatus
        );
        const response = await fetch(`/api/jobs/${job.job_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: previousStatus,
            // Reset tracking fields when reverting out of the applied pipeline
            ...(leavingPipeline
              ? {
                  application_date: null,
                  follow_up_at: null,
                  next_event_at: null,
                  next_event_label: null,
                }
              : {}),
          }),
        });
        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(
            errorData?.error || `HTTP error! status: ${response.status}`
          );
        }
        toast.success(`Reverted to ${previousStatus}`);
        router.refresh();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "An unknown error occurred.";
        toast.error(message);
      } finally {
        setUpdatingJobId(null);
      }
    },
    [router]
  );

  const handleStatusChange = useCallback(
    async (
      job: Job,
      payload: {
        status: AppliedStatus;
        next_event_at: string | null;
        next_event_label: string | null;
        follow_up_at: string | null;
        note: string;
      }
    ) => {
      setUpdatingJobId(job.job_id);
      markJobMutated(job.job_id);
      try {
        const response = await fetch(`/api/jobs/${job.job_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: payload.status,
            next_event_at: payload.next_event_at,
            next_event_label: payload.next_event_label,
            follow_up_at: payload.follow_up_at,
            note: payload.note || undefined,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(
            errorData?.error || `HTTP error! status: ${response.status}`
          );
        }

        setModalJob(null);
        const previousStatus = job.status;
        toast.success(`Moved to ${APPLIED_STATUS_META[payload.status].label}`, {
          action: { label: "Undo", onClick: () => handleUndoStatus(job, previousStatus) },
          duration: 8000,
        });
        router.refresh();
      } catch (error) {
        console.error("Error updating job status:", error);
        const message =
          error instanceof Error ? error.message : "An unknown error occurred.";
        toast.error(message);
        throw error instanceof Error ? error : new Error(message);
      } finally {
        setUpdatingJobId(null);
      }
    },
    [router, handleUndoStatus]
  );

  const handleQuickFollowUp = useCallback(
    async (job: Job, days: number) => {
      const due = new Date();
      due.setDate(due.getDate() + days);
      setUpdatingJobId(job.job_id);
      markJobMutated(job.job_id);
      try {
        const response = await fetch(`/api/jobs/${job.job_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            follow_up_at: due.toISOString(),
          }),
        });
        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(
            errorData?.error || `HTTP error! status: ${response.status}`
          );
        }
        toast.success(`Reminder set for ${days} days from now`);
        router.refresh();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "An unknown error occurred.";
        toast.error(message);
      } finally {
        setUpdatingJobId(null);
      }
    },
    [router]
  );

  const handleSaveNotes = useCallback(
    async (jobId: string, notes: string) => {
      try {
        const response = await fetch(`/api/jobs/${jobId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes }),
        });
        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          throw new Error(
            errorData?.error || `HTTP error! status: ${response.status}`
          );
        }
        toast.success("Note saved");
        router.refresh();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "An unknown error occurred.";
        toast.error(message);
        throw error;
      }
    },
    [router]
  );

  const openStatusModal = useCallback((job: Job, status: AppliedStatus) => {
    setModalJob(job);
    setModalStatus(status);
  }, []);

  const sortOptions: { field: SortField; label: string }[] = [
    { field: "application_date", label: "Date" },
    { field: "resume_score", label: "Match" },
    { field: "follow_up_at", label: "Follow-up" },
  ];

  const EmptyState = () => {
    const isFiltered = activeStatusFilter !== "all" || followUpOnly;
    return (
      <div className={`${homeCard} flex flex-col items-center px-6 py-14 text-center`}>
        <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-subtle-foreground">
          {isFiltered ? <AlertTriangle className="size-6" /> : <Briefcase className="size-6" />}
        </span>
        <h3 className="text-base font-bold text-foreground">
          {isFiltered ? "Nothing matches this filter" : "No applications yet"}
        </h3>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {isFiltered
            ? "Try another status or clear your search."
            : "When you mark a job as applied, it shows up here so you can follow up on time."}
        </p>
        {isFiltered ? (
          <button
            type="button"
            onClick={() => updateSearchParams({ applicationStatus: null, followUpOnly: null, query: null })}
            className="mt-5 inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
          >
            Clear filters
          </button>
        ) : (
          <Link
            href="/"
            className="mt-5 inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Star className="size-4" />
            Start applying
          </Link>
        )}
      </div>
    );
  };

  return (
    // Only the list scrolls; filters, sort and pagination stay in place.
    <div className="flex min-h-0 flex-1 flex-col gap-3 pb-1">
      {/* Status filter + follow-up toggle */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <AppliedStatsBar
          counts={statusCounts}
          activeFilter={followUpOnly ? "" : activeStatusFilter}
          onSelectFilter={(key) =>
            updateSearchParams({
              applicationStatus: key === "all" ? null : key,
              followUpOnly: null,
            })
          }
        />
        <FollowUpBanner
          count={statusCounts.needsFollowUp}
          active={followUpOnly}
          onClick={() =>
            updateSearchParams({
              followUpOnly: followUpOnly ? null : "true",
              applicationStatus: null,
            })
          }
        />
      </div>

      {jobs.length > 0 ? (
        <section className={`${homeCard} flex min-h-0 flex-1 flex-col overflow-clip`}>
          {/* Count + sort */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 sm:px-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {totalCount} application{totalCount === 1 ? "" : "s"}
              {activeStatusFilter !== "all" &&
                ` · ${
                  APPLIED_STATUS_META[activeStatusFilter as AppliedStatus]?.label ??
                  activeStatusFilter
                }`}
              {followUpOnly && " · to follow up"}
            </p>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-subtle-foreground max-sm:hidden">Sort</span>
              <div className={segmentTrack} role="group" aria-label="Sort applications">
                {sortOptions.map((opt) => {
                  const active = sortBy === opt.field;
                  const asc = searchParams.get("sortOrder") === "asc";
                  return (
                    <button
                      key={opt.field}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        updateSearchParams({
                          sortBy: opt.field,
                          sortOrder: active && asc ? "desc" : "asc",
                          page: null,
                        })
                      }
                      className={`${segmentItem(active)} px-2.5`}
                    >
                      {opt.label}
                      {active &&
                        (asc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <ul className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {jobs.map((job) => (
              <AppliedJobCard
                key={job.job_id}
                job={job}
                isUpdating={updatingJobId === job.job_id}
                followUpThresholdDays={followUpThresholdDays}
                onStatusChange={handleStatusChange}
                onQuickFollowUp={handleQuickFollowUp}
                onSaveNotes={handleSaveNotes}
                onOpenStatusModal={openStatusModal}
                onUndo={handleUndoStatus}
              />
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="shrink-0 border-t border-border/60 px-4 py-2 sm:px-5">
              <PaginationControls currentPage={currentPage} totalPages={totalPages} />
            </div>
          )}
        </section>
      ) : (
        <EmptyState />
      )}

      {/* Status change modal */}
      {modalJob && (
        <StatusChangeModal
          job={modalJob}
          targetStatus={modalStatus}
          initialEventAt={modalJob.next_event_at ?? null}
          initialEventLabel={modalJob.next_event_label ?? null}
          initialFollowUpAt={
            modalJob.follow_up_at
              ? formatDateTimeForInput(modalJob.follow_up_at)
              : null
          }
          onClose={() => setModalJob(null)}
          onSubmit={(payload) => handleStatusChange(modalJob, payload)}
        />
      )}

    </div>
  );
}