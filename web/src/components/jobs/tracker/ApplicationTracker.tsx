"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Briefcase, ClipboardList, RefreshCw, Search, Star, X } from "lucide-react";
import { toast } from "sonner";
import type { ApplicationOutcome, Job, StepFeeling } from "@/types";
import {
  APPLIED_STATUSES,
  APPLIED_STATUS_META,
  CLOSED_STATUSES,
  CLOSE_REASONS,
  countApplications,
  getLastActivity,
  getNextAction,
  getReachedStep,
  isActiveStatus,
  isClosedStatus,
  needsAction,
  parseSteps,
  type AppliedStatus,
} from "@/lib/applied-status";
import { homeCard, iconPill, segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { useHydrated } from "@/components/ThemeToggle";
import { emitNeedsAction } from "@/lib/habit-events";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import TrackerRow from "./TrackerRow";
import ApplicationDetail from "./ApplicationDetail";
import AddStepDialog, { type NewStepInput } from "./AddStepDialog";
import OutcomeDialog from "./OutcomeDialog";
import type { TrackerActions } from "./types";

type View = "active" | "needs_action" | "applied" | "interviewing" | "offer" | "closed";
type ClosedFilter = "all" | AppliedStatus;
type SortKey = "activity" | "applied" | "match";

const VIEWS: View[] = ["active", "needs_action", "applied", "interviewing", "offer", "closed"];

function initialView(params: URLSearchParams): View {
  const v = params.get("view");
  if (v && (VIEWS as string[]).includes(v)) return v as View;
  if (params.get("followUpOnly") === "true") return "needs_action";
  return "active";
}

async function api<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

/** Priority for the "Needs action" view: past steps to review and today's interviews first. */
function urgency(job: Job, now: number): number {
  const a = getNextAction(job, now);
  if (a.kind === "review") return 0;
  if (a.kind === "upcoming" && a.today) return 1;
  if (a.kind === "follow_up") return 2;
  if (a.kind === "suggest_no_response") return 3;
  return 4;
}

export default function ApplicationTracker({
  initialJobs,
  needsDbUpdate,
}: {
  initialJobs: Job[];
  needsDbUpdate: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hydrated = useHydrated();
  const { markJobMutated } = useRealtimeJobs();

  // Server data → local state (kept in sync when the server sends a fresh list).
  const [jobs, setJobs] = useState<Job[]>(initialJobs);
  const [serverJobs, setServerJobs] = useState(initialJobs);
  if (serverJobs !== initialJobs) {
    setServerJobs(initialJobs);
    setJobs(initialJobs);
  }

  const [view, setView] = useState<View>(() => initialView(new URLSearchParams(searchParams.toString())));
  const [closedFilter, setClosedFilter] = useState<ClosedFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("activity");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addStepJob, setAddStepJob] = useState<Job | null>(null);
  const [outcomeJob, setOutcomeJob] = useState<Job | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // "now" ticks every minute so waiting days and "today" labels stay correct.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Keep the chosen view in the URL so links like ?view=needs_action work.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (view === "active") url.searchParams.delete("view");
    else url.searchParams.set("view", view);
    url.searchParams.delete("followUpOnly");
    window.history.replaceState(null, "", url.toString());
  }, [view]);

  const counts = useMemo(() => countApplications(jobs, now), [jobs, now]);

  // Keep the navbar's Applied badge in step with this page.
  useEffect(() => {
    emitNeedsAction(counts.needsAction);
  }, [counts.needsAction]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = jobs.filter((job) => {
      if (q && !`${job.job_title} ${job.company}`.toLowerCase().includes(q)) return false;
      switch (view) {
        case "active":
          return isActiveStatus(job.status);
        case "needs_action":
          return needsAction(job, now);
        case "closed":
          return isClosedStatus(job.status) && (closedFilter === "all" || job.status === closedFilter);
        default:
          return job.status === view;
      }
    });
    const activity = (j: Job) => getLastActivity(j, now)?.at ?? 0;
    return filtered.sort((a, b) => {
      if (view === "needs_action") {
        const d = urgency(a, now) - urgency(b, now);
        if (d !== 0) return d;
      }
      if (sort === "match") return (b.resume_score ?? -1) - (a.resume_score ?? -1);
      if (sort === "applied") {
        return new Date(b.application_date ?? 0).getTime() - new Date(a.application_date ?? 0).getTime();
      }
      return activity(b) - activity(a);
    });
  }, [jobs, view, closedFilter, query, sort, now]);

  const selected = jobs.find((j) => j.job_id === selectedId) ?? visible[0] ?? null;

  const mergeJob = useCallback((updated: Job) => {
    setJobs((prev) => {
      if (!APPLIED_STATUSES.includes(updated.status as AppliedStatus)) {
        return prev.filter((j) => j.job_id !== updated.job_id);
      }
      return prev.map((j) => (j.job_id === updated.job_id ? { ...j, ...updated } : j));
    });
  }, []);

  /** Runs a mutation with a busy state, realtime suppression and error toast. */
  const run = useCallback(
    async <T,>(job: Job, fn: () => Promise<T>): Promise<T | undefined> => {
      setBusyId(job.job_id);
      markJobMutated(job.job_id);
      try {
        return await fn();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
        return undefined;
      } finally {
        setBusyId(null);
      }
    },
    [markJobMutated]
  );

  const patchJob = useCallback(
    (job: Job, body: Record<string, unknown>) =>
      api<Job>(`/api/jobs/${job.job_id}`, { method: "PATCH", body: JSON.stringify(body) }).then((updated) => {
        mergeJob(updated);
        return updated;
      }),
    [mergeJob]
  );

  const stepCall = useCallback(
    (job: Job, body: Record<string, unknown>) =>
      api<{ job: Job; statusChange: { to: AppliedStatus } | null }>(`/api/jobs/${job.job_id}/steps`, {
        method: "POST",
        body: JSON.stringify(body),
      }).then((res) => {
        mergeJob(res.job);
        return res;
      }),
    [mergeJob]
  );

  const actions: TrackerActions = useMemo(() => {
    const moveTo = async (job: Job, status: AppliedStatus) => {
      const previous = { status: job.status, outcome: job.application_outcome ?? null };
      const closing = APPLIED_STATUS_META[status].closed;
      const updated = await run(job, () =>
        patchJob(job, {
          status,
          application_outcome: closing
            ? { reached_step: getReachedStep(job), closed_at: new Date().toISOString() }
            : null,
          ...(closing ? { follow_up_at: null } : {}),
        })
      );
      if (!updated) return;
      const undo = () =>
        void run(job, () =>
          patchJob(job, { status: previous.status, application_outcome: previous.outcome })
        );
      const canAddReason = closing && (CLOSE_REASONS[status]?.length ?? 0) > 0;
      toast.success(`Moved to ${APPLIED_STATUS_META[status].label}`, {
        duration: 8000,
        action: canAddReason
          ? { label: "Add reason", onClick: () => setOutcomeJob(updated) }
          : { label: "Undo", onClick: undo },
        ...(canAddReason ? { cancel: { label: "Undo", onClick: undo } } : {}),
      });
    };

    return {
      openAddStep: (job) => setAddStepJob(job),
      addStep: async (job, input: NewStepInput) => {
        const res = await run(job, () => stepCall(job, { action: "add", ...input }));
        if (!res) throw new Error("not saved");
        toast.success(
          res.statusChange
            ? `Step added. Moved to ${APPLIED_STATUS_META[res.statusChange.to].label}.`
            : "Step added"
        );
      },
      reviewStep: async (job, stepId, feeling: StepFeeling) => {
        const res = await run(job, () => stepCall(job, { action: "update", id: stepId, done: true, feeling }));
        if (res) toast.success("Thanks, saved how it went");
      },
      deleteStep: async (job, stepId) => {
        const res = await run(job, () => stepCall(job, { action: "delete", id: stepId }));
        if (res) toast.success("Step removed");
      },
      followedUp: async (job) => {
        const res = await run(job, () => stepCall(job, { action: "add", type: "follow_up" }));
        if (!res) return;
        const latest = parseSteps(res.job.application_steps)
          .filter((s) => s.type === "follow_up")
          .pop();
        toast.success("Follow-up logged. We'll nudge you again if there's no reply.", {
          duration: 8000,
          action: latest
            ? { label: "Undo", onClick: () => void run(job, () => stepCall(job, { action: "delete", id: latest.id })) }
            : undefined,
        });
      },
      remindLater: async (job, days) => {
        const due = new Date();
        due.setDate(due.getDate() + days);
        const updated = await run(job, () => patchJob(job, { follow_up_at: due.toISOString() }));
        if (updated) toast.success(`We'll remind you in ${days} days`);
      },
      moveTo,
      openOutcome: (job) => setOutcomeJob(job),
      saveNotes: async (jobId, notes) => {
        const job = jobs.find((j) => j.job_id === jobId);
        if (!job) return;
        const updated = await run(job, () => patchJob(job, { notes }));
        if (!updated) throw new Error("not saved");
        toast.success("Note saved");
      },
      undoApplication: async (job) => {
        const history = job.status_history ?? [];
        const before = history.find((h) => h.to === "applied")?.from;
        const target = before && !APPLIED_STATUSES.includes(before as AppliedStatus) ? before : "new";
        const updated = await run(job, () =>
          patchJob(job, {
            status: target,
            application_date: null,
            follow_up_at: null,
            next_event_at: null,
            next_event_label: null,
          })
        );
        if (updated) {
          setSheetOpen(false);
          toast.success("Removed from your applied list");
        }
      },
    };
  }, [jobs, patchJob, run, stepCall]);

  const saveOutcome = async (outcome: ApplicationOutcome) => {
    if (!outcomeJob) return;
    const updated = await run(outcomeJob, () => patchJob(outcomeJob, { application_outcome: outcome }));
    if (!updated) throw new Error("not saved");
    toast.success("Saved");
  };

  const refresh = () => {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 800);
  };

  const pills: { id: View; label: string; count: number; dot?: string; warn?: boolean }[] = [
    { id: "active", label: "Active", count: counts.active },
    { id: "needs_action", label: "Needs action", count: counts.needsAction, warn: true },
    { id: "applied", label: "Applied", count: counts.byStatus.applied, dot: APPLIED_STATUS_META.applied.dotClass },
    { id: "interviewing", label: "Interviewing", count: counts.byStatus.interviewing, dot: APPLIED_STATUS_META.interviewing.dotClass },
    { id: "offer", label: "Offer", count: counts.byStatus.offer, dot: APPLIED_STATUS_META.offer.dotClass },
    { id: "closed", label: "Closed", count: counts.closed },
  ];

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-7xl flex-col px-1 pt-3 sm:px-4 sm:pt-5">
      {/* Header */}
      <div className="mb-4 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Applied</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Every application in one place. We&apos;ll tell you when to follow up.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="relative flex h-9 min-w-0 flex-1 items-center rounded-full border border-border/70 bg-card transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/30 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 size-4 text-subtle-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search job or company"
              aria-label="Search applications"
              className="h-full w-full rounded-full bg-transparent pl-9 pr-8 text-sm text-foreground outline-none placeholder:text-subtle-foreground"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 rounded-full p-1 text-subtle-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </label>
          <button type="button" onClick={refresh} className={iconPill} aria-label="Refresh" title="Refresh">
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-3 flex shrink-0 flex-col gap-2">
        <div className="custom-scrollbar -mx-1 overflow-x-auto px-1 pb-0.5">
          <div className={segmentTrack} role="group" aria-label="Filter applications">
            {pills.map((p) => {
              const active = view === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setView(p.id);
                    setSelectedId(null);
                  }}
                  className={`${segmentItem(active)} whitespace-nowrap`}
                >
                  {p.dot && <span className={`size-2 rounded-full ${p.dot}`} />}
                  {p.label}
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                      p.warn && p.count > 0
                        ? "bg-warning text-warning-foreground"
                        : active
                          ? "bg-muted text-foreground-secondary"
                          : "text-subtle-foreground"
                    }`}
                  >
                    {p.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {view === "closed" && (
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...CLOSED_STATUSES] as ClosedFilter[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setClosedFilter(s)}
                aria-pressed={closedFilter === s}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  closedFilter === s
                    ? "border-inverse bg-inverse text-inverse-foreground"
                    : "border-border/70 bg-card text-muted-foreground hover:bg-surface-raised"
                }`}
              >
                {s !== "all" && <span className={`size-1.5 rounded-full ${APPLIED_STATUS_META[s].dotClass}`} />}
                {s === "all" ? "All closed" : APPLIED_STATUS_META[s].label}
                <span className="tabular-nums opacity-70">
                  {s === "all" ? counts.closed : counts.byStatus[s]}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List + detail */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 pb-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className={`${homeCard} flex min-h-0 flex-col overflow-clip`}>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
            <p className="text-xs font-semibold text-muted-foreground">
              {visible.length} application{visible.length === 1 ? "" : "s"}
            </p>
            {view !== "needs_action" && (
              <div className={segmentTrack} role="group" aria-label="Sort">
                {(
                  [
                    { id: "activity", label: "Recent" },
                    { id: "applied", label: "Applied" },
                    { id: "match", label: "Match" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={sort === s.id}
                    onClick={() => setSort(s.id)}
                    className={`${segmentItem(sort === s.id)} px-2.5`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!hydrated ? (
            <ul className="min-h-0 flex-1 space-y-px overflow-hidden" aria-hidden>
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3.5">
                  <span className="size-10 animate-pulse rounded-full bg-muted" />
                  <span className="h-10 flex-1 animate-pulse rounded-lg bg-muted" />
                </li>
              ))}
            </ul>
          ) : visible.length > 0 ? (
            <ul className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {visible.map((job) => (
                <TrackerRow
                  key={job.job_id}
                  job={job}
                  now={now}
                  selected={selected?.job_id === job.job_id}
                  busy={busyId === job.job_id}
                  actions={actions}
                  onSelect={() => {
                    setSelectedId(job.job_id);
                    if (window.matchMedia("(max-width: 1023px)").matches) setSheetOpen(true);
                  }}
                />
              ))}
            </ul>
          ) : (
            <EmptyState view={view} total={jobs.length} hasQuery={Boolean(query)} onShowActive={() => setView("active")} />
          )}
        </section>

        {/* Detail (desktop) */}
        <section className={`${homeCard} custom-scrollbar hidden min-h-0 overflow-y-auto overscroll-contain p-5 lg:block`}>
          {needsDbUpdate && <DbUpdateNote />}
          {hydrated && selected ? (
            <ApplicationDetail key={selected.job_id} job={selected} now={now} actions={actions} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
              <ClipboardList className="mb-2 size-6 text-subtle-foreground" />
              Pick an application to see its journey.
            </div>
          )}
        </section>
      </div>

      {/* Detail (phones) */}
      <AppDialog open={sheetOpen && Boolean(selected)} onOpenChange={setSheetOpen} size="lg" className="lg:hidden">
        <AppDialogHeader title={selected?.company ?? "Application"} description={selected?.job_title} />
        <AppDialogBody>
          {needsDbUpdate && <DbUpdateNote />}
          {selected && <ApplicationDetail key={selected.job_id} job={selected} now={now} actions={actions} />}
        </AppDialogBody>
      </AppDialog>

      <AddStepDialog
        key={addStepJob?.job_id ?? "none"}
        job={addStepJob}
        open={Boolean(addStepJob)}
        onOpenChange={(open) => !open && setAddStepJob(null)}
        onSave={(input) => (addStepJob ? actions.addStep(addStepJob, input) : Promise.resolve())}
      />
      <OutcomeDialog
        key={`${outcomeJob?.job_id ?? "none"}-${outcomeJob?.status ?? ""}`}
        job={outcomeJob}
        open={Boolean(outcomeJob)}
        onOpenChange={(open) => !open && setOutcomeJob(null)}
        onSave={saveOutcome}
      />
    </div>
  );
}

function DbUpdateNote() {
  return (
    <p className="mb-4 rounded-xl border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
      Steps and follow-ups need a quick database update. Use the update banner at the top of the page.
    </p>
  );
}

function EmptyState({
  view,
  total,
  hasQuery,
  onShowActive,
}: {
  view: View;
  total: number;
  hasQuery: boolean;
  onShowActive: () => void;
}) {
  if (total === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted text-subtle-foreground">
          <Briefcase className="size-6" />
        </span>
        <h3 className="text-base font-bold text-foreground">No applications yet</h3>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          When you mark a job as applied, it shows up here so you can follow up on time.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <Star className="size-4" />
          Start applying
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <h3 className="text-base font-bold text-foreground">
        {hasQuery ? "No matches" : view === "needs_action" ? "You're all caught up" : "Nothing here"}
      </h3>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
        {hasQuery
          ? "Try a different search."
          : view === "needs_action"
            ? "No follow-ups or interviews need you right now."
            : "No applications in this group."}
      </p>
      {view !== "active" && !hasQuery && (
        <button
          type="button"
          onClick={onShowActive}
          className="mt-4 inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-sm font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
        >
          Show active
        </button>
      )}
    </div>
  );
}
