"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CircleHelp, Inbox, Loader2, Plus, Sparkles, Star, ThumbsUp } from "lucide-react";
import type { Job } from "@/types";
import type { JobsTabCounts } from "@/lib/supabase/queries";
import type { JobListSort, JobListTab } from "@/lib/jobs-list";
import { changeCounts, listOf } from "@/lib/jobs/lists";
import { listKey, recallList, rememberList } from "@/lib/jobs-list-memory";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import SearchComponent from "../SearchComponent";
import FilterButton from "../FilterButton";
import RefreshButton from "../RefreshButton";
import { JobImportModal } from "../JobImportModal";
import JobDetailView from "../details/JobDetailView";
import JobRow from "./JobRow";
import { useResumeStages } from "./useResumeStages";
import { useMoveJob } from "@/components/jobs/useMoveJob";
import { useTellUsWhy } from "@/components/jobs/pass/PassReasonDialog";
import FindJobsButton from "@/components/phone/FindJobsButton";
import StatusLine from "@/components/queue/StatusLine";
import JobsPhoneHeader from "@/components/phone/jobs/JobsPhoneHeader";

import { AppSelect } from "@/components/ui/app-select";
const TABS: {
  id: JobListTab;
  label: string;
  href: string;
  icon: typeof Star;
  count: (c: JobsTabCounts) => number;
  fresh?: (c: JobsTabCounts) => number | undefined;
}[] = [
  {
    id: "matches",
    label: "Matches",
    href: "/jobs/matches",
    icon: Star,
    count: (c) => c.matchesCount,
    fresh: (c) => c.matchesTodayCount,
  },
  { id: "interested", label: "Interested", href: "/jobs/interested", icon: ThumbsUp, count: (c) => c.interestedCount },
  { id: "maybe", label: "Maybe", href: "/jobs/maybe", icon: CircleHelp, count: (c) => c.maybeCount },
];

const SORTS: { id: JobListSort; label: string }[] = [
  { id: "total", label: "Best match" },
  { id: "newest", label: "Newest" },
  { id: "dream", label: "What you want" },
  { id: "ats", label: "Easiest to get" },
];

const EMPTY: Record<JobListTab, { title: string; body: string; cta?: { label: string; href: string } }> = {
  matches: {
    title: "No matches to decide on",
    body: "Good matches appear here as they are found. You can also add a job you found yourself.",
    cta: { label: "See Maybe", href: "/jobs/maybe" },
  },
  interested: {
    title: "Nothing here yet",
    body: "Give a job a thumbs up and it moves here, with a resume written for it.",
    cta: { label: "See matches", href: "/jobs/matches" },
  },
  maybe: {
    title: "Nothing in Maybe",
    body: "Jobs that are close to what you want, but not quite, wait here for two weeks.",
    cta: { label: "See matches", href: "/jobs/matches" },
  },
};

/** Wide enough for the list and the job side by side. */
const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

interface JobsBoardProps {
  tab: JobListTab;
  initialJobs: Job[];
  total: number;
  tabCounts: JobsTabCounts;
  sort: JobListSort;
}

export default function JobsBoard({ tab, initialJobs, total: initialTotal, tabCounts, sort }: JobsBoardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { markJobMutated } = useRealtimeJobs();
  const tellUsWhy = useTellUsWhy();

  // Back from a job that was opened from this list: carry on where it was left.
  const [recalled] = useState(() =>
    recallList(listKey(tab, new URLSearchParams(searchParams.toString())), searchParams.get("selectedJobId")),
  );
  const [jobs, setJobs] = useState<Job[]>(recalled?.jobs ?? initialJobs);
  const [total, setTotal] = useState(recalled?.total ?? initialTotal);
  const [counts, setCounts] = useState(recalled?.counts ?? tabCounts);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => searchParams.get("selectedJobId") ?? initialJobs[0]?.job_id ?? null,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  useLayoutEffect(() => {
    if (recalled && listRef.current) listRef.current.scrollTop = recalled.scrollTop;
  }, [recalled]);

  /** Jobs changed here, as they are now. Also the ones that left the list, so Undo can count them back. */
  const lastKnown = useRef(new Map<string, Job>());

  // Fresh server data (filters changed, refresh, new jobs found): start over from it.
  const shownData = useRef(initialJobs);
  useEffect(() => {
    if (shownData.current === initialJobs) return;
    shownData.current = initialJobs;
    setJobs(initialJobs);
    setTotal(initialTotal);
    setCounts(tabCounts);
    lastKnown.current.clear();
    setSelectedId((prev) =>
      prev && initialJobs.some((j) => j.job_id === prev) ? prev : searchParams.get("selectedJobId") ?? initialJobs[0]?.job_id ?? null,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJobs, initialTotal, tabCounts]);

  const selected = jobs.find((j) => j.job_id === selectedId) ?? null;
  const hasMore = jobs.length < total;

  // Keep the selected job in the URL (shareable, and Back returns to it).
  useEffect(() => {
    const url = new URL(window.location.href);
    // Without the side-by-side view nothing is selected: only opening a job puts it in the URL.
    if (selectedId && isDesktop()) url.searchParams.set("selectedJobId", selectedId);
    else url.searchParams.delete("selectedJobId");
    url.searchParams.delete("page");
    window.history.replaceState(null, "", url.toString());
  }, [selectedId]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("selectedJobId");
      params.delete("page");
      params.set("tab", tab);
      params.set("offset", String(jobs.length));
      const res = await fetch(`/api/jobs/list?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Couldn't load more jobs");
      setJobs((prev) => {
        const seen = new Set(prev.map((j) => j.job_id));
        return [...prev, ...(data.jobs as Job[]).filter((j) => !seen.has(j.job_id))];
      });
      setTotal(data.total);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load more jobs");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, searchParams, tab, jobs.length]);

  // Endless scroll: load the next batch when the bottom of the list comes into view.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && void loadMore(), {
      root: listRef.current,
      rootMargin: "400px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, hasMore]);

  const select = useCallback(
    (job: Job) => {
      if (!isDesktop()) {
        const params = new URLSearchParams(searchParams.toString());
        rememberList({
          key: listKey(tab, params),
          openedId: job.job_id,
          jobs,
          total,
          counts,
          scrollTop: listRef.current?.scrollTop ?? 0,
        });
        params.set("selectedJobId", job.job_id);
        const source = `${pathname}?${params}`;
        // The phone's Back returns to this address, so it has to name the opened job as well.
        window.history.replaceState(null, "", source);
        router.push(`/jobs/${job.job_id}?source=${encodeURIComponent(source)}`);
        return;
      }
      setSelectedId(job.job_id);
    },
    [pathname, router, searchParams, tab, jobs, total, counts],
  );

  // Remove a job (applied / passed) and move on to the next one.
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const placeOf = useRef(new Map<string, number>());
  /** Keeps the numbers on the tabs right, wherever the job went. */
  const track = useCallback((job: Job) => {
    const before = lastKnown.current.get(job.job_id) ?? jobsRef.current.find((j) => j.job_id === job.job_id);
    if (!before) return;
    const after = { ...before, ...job };
    lastKnown.current.set(job.job_id, after);
    setCounts((c) => changeCounts(c, before, after));
  }, []);

  /** Takes a job off this list. `job` is how it is now. */
  const removeJob = useCallback((job: Job) => {
    track(job);
    const prev = jobsRef.current;
    const idx = prev.findIndex((j) => j.job_id === job.job_id);
    if (idx === -1) return;
    placeOf.current.set(job.job_id, idx);
    const next = prev.filter((j) => j.job_id !== job.job_id);
    setJobs(next);
    setSelectedId((cur) => (cur === job.job_id ? next[Math.min(idx, next.length - 1)]?.job_id ?? null : cur));
    setTotal((t) => Math.max(0, t - 1));
  }, [track]);

  const restoreJob = useCallback((job: Job) => {
    track(job);
    const prev = jobsRef.current;
    if (prev.some((j) => j.job_id === job.job_id)) {
      setJobs(prev.map((j) => (j.job_id === job.job_id ? { ...j, ...job } : j)));
      return;
    }
    const next = [...prev];
    next.splice(Math.min(placeOf.current.get(job.job_id) ?? 0, next.length), 0, job);
    setJobs(next);
    setTotal((t) => t + 1);
    setSelectedId(job.job_id);
  }, [track]);

  const updateJob = useCallback((job: Job) => {
    track(job);
    setJobs((prev) => prev.map((j) => (j.job_id === job.job_id ? { ...j, ...job } : j)));
  }, [track]);
  const resumeStages = useResumeStages(jobs, updateJob);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** A job went to another list, or came back from it with Undo. */
  const onMoved = useCallback(
    (job: Job) => {
      const known = lastKnown.current.has(job.job_id) || jobsRef.current.some((j) => j.job_id === job.job_id);
      // Undone after another list opened, or after this one was loaded again: ask for it fresh.
      if (!mounted.current || !known) router.refresh();
      else if (listOf(job) === tab) restoreJob(job);
      else removeJob(job);
    },
    [tab, removeJob, restoreJob, router],
  );
  const { move } = useMoveJob(onMoved);

  const quickPass = async (job: Job) => {
    removeJob({ ...job, is_interested: false });
    markJobMutated(job.job_id);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_interested: false }),
      });
      if (!res.ok) throw new Error();
      toast.success("Hidden from your list", {
        action: {
          label: "Undo",
          onClick: async () => {
            markJobMutated(job.job_id);
            const undo = await fetch(`/api/jobs/${job.job_id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ is_interested: job.is_interested ?? null }),
            });
            if (undo.ok) onMoved(job);
            else toast.error("Couldn't undo");
          },
        },
        cancel: tellUsWhy(job),
        duration: 8000,
      });
    } catch {
      restoreJob(job);
      toast.error("Couldn't hide that job");
    }
  };

  // Keyboard: ↑/↓ or j/k move through the list.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
      if (!dir || !isDesktop()) return;
      e.preventDefault();
      const idx = jobs.findIndex((j) => j.job_id === selectedId);
      const next = jobs[Math.max(0, Math.min(jobs.length - 1, idx + dir))];
      if (next) {
        setSelectedId(next.job_id);
        rowRefs.current.get(next.job_id)?.scrollIntoView({ block: "nearest" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jobs, selectedId]);

  const tabHref = (href: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("selectedJobId");
    params.delete("page");
    if (href === "/jobs/interested") params.delete("interest");
    const qs = params.toString();
    return qs ? `${href}?${qs}` : href;
  };

  const setSort = (id: JobListSort) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("selectedJobId");
    if (id === "total") params.delete("sort");
    else params.set("sort", id);
    router.push(`${pathname}?${params.toString()}`);
  };

  const headline = useMemo(() => {
    if (tab === "maybe") return "Close to what you want, but not quite. Each job leaves after two weeks.";
    if (counts.readyCount > 0)
      return `${counts.readyCount} ${counts.readyCount === 1 ? "resume is" : "resumes are"} ready. Each one takes about 10 minutes to send.`;
    if ((counts.matchesTodayCount ?? 0) > 0)
      return `${counts.matchesTodayCount} new ${counts.matchesTodayCount === 1 ? "match" : "matches"} since yesterday.`;
    if (tab === "interested") return "The jobs you liked. Each one gets its own resume.";
    return "Give a thumbs up to the jobs you like. They move to Interested.";
  }, [counts, tab]);

  const empty = EMPTY[tab];
  const filtered = Boolean(
    searchParams.get("query") || searchParams.get("provider") || searchParams.get("interest") || searchParams.get("minScore"),
  );

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col px-1 sm:px-3">
      {/* Header */}
      <header className="shrink-0 space-y-3 pb-3">
        <JobsPhoneHeader onAddJob={() => setIsImportOpen(true)} />
        <div className="flex flex-col gap-3 max-md:hidden lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Jobs</h1>
            <p className="mt-1 text-sm text-muted-foreground">{headline}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchComponent />
            <FilterButton />
            <RefreshButton currentPage={1} />
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
              title="Add a job you found somewhere else"
            >
              <Plus className="size-3.5" /> Add a job
            </button>
          </div>
        </div>

        <StatusLine className="px-1.5 md:px-0" />

        <nav className="flex gap-1 overflow-x-auto rounded-full border border-border/70 bg-muted/70 p-1 sm:inline-flex" aria-label="Job lists">
          {TABS.map((t) => {
            const active = t.id === tab;
            const Icon = t.icon;
            const fresh = t.fresh?.(counts) ?? 0;
            return (
              <Link
                key={t.id}
                href={tabHref(t.href)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all max-md:h-11 max-md:flex-1 max-md:justify-center max-md:gap-1.5 max-md:px-2 ${
                  active ? "bg-card text-foreground shadow-sm ring-1 ring-border/60" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className={`size-4 max-md:hidden ${active ? "text-primary" : ""}`} />
                {t.label}
                <span className="rounded-full bg-surface-raised px-1.5 text-[11px] max-md:text-xs font-bold tabular-nums text-muted-foreground">
                  {t.count(counts)}
                </span>
                {fresh > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold tabular-nums text-primary-foreground max-md:hidden" title="Found in the last day">
                    +{fresh}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* List + selected job */}
      <div className="flex min-h-0 flex-1 gap-4">
        <section className="flex min-h-0 w-full flex-col rounded-2xl border border-border/70 bg-card shadow-xs lg:w-[400px] lg:shrink-0 xl:w-[430px]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
            <span className="text-xs max-md:text-sm font-semibold text-muted-foreground">
              {total} {total === 1 ? "job" : "jobs"}
              {filtered && <span className="font-normal"> · filtered</span>}
            </span>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground max-md:text-sm">
              Sort
              <AppSelect
                size="sm"
                value={sort}
                onValueChange={(v) => setSort(v as JobListSort)}
                aria-label="Sort"
                className="h-7 min-w-36 rounded-full text-xs font-semibold max-md:h-11 max-md:text-sm"
                options={SORTS.map((s) => ({ value: s.id, label: s.label }))}
              />
            </label>
          </div>

          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-2 max-md:overscroll-contain max-md:p-1">
            {jobs.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
                <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-raised text-subtle-foreground">
                  <Inbox className="size-5" />
                </span>
                <p className="text-sm font-semibold text-foreground max-md:text-base">{filtered ? "No jobs match your filters" : empty.title}</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground max-md:text-sm">
                  {filtered ? (
                    "Try clearing the search or filters."
                  ) : tab === "matches" ? (
                    <>
                      <span className="max-md:hidden">{empty.body}</span>
                      <span className="md:hidden">Look for jobs now, or add one you found yourself.</span>
                    </>
                  ) : (
                    empty.body
                  )}
                </p>
                {!filtered && tab === "matches" && <FindJobsButton className="mt-4 md:hidden" />}
                {!filtered && empty.cta && !(tab === "matches" && counts.maybeCount === 0) && (
                  <Link
                    href={empty.cta.href}
                    className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 max-md:h-12 max-md:px-6 max-md:text-base"
                  >
                    {empty.cta.label} <ArrowRight className="size-3.5" />
                  </Link>
                )}
              </div>
            ) : (
              <>
                <ul className="space-y-1">
                  {jobs.map((job) => (
                    <JobRow
                      key={job.job_id}
                      ref={(el) => {
                        if (el) rowRefs.current.set(job.job_id, el);
                        else rowRefs.current.delete(job.job_id);
                      }}
                      job={job}
                      selected={job.job_id === selectedId}
                      resumeStage={job.is_interested && job.status === "new" ? resumeStages.get(job.job_id) : undefined}
                      onSelect={() => select(job)}
                      onPass={() => void quickPass(job)}
                      onAdd={() => void move(job, "list")}
                    />
                  ))}
                </ul>
                <div ref={sentinelRef} className="py-4 text-center text-xs text-muted-foreground max-md:text-sm">
                  {loadingMore ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="size-3.5 animate-spin" /> Loading more…
                    </span>
                  ) : hasMore ? (
                    <button type="button" onClick={() => void loadMore()} className="font-semibold text-primary hover:underline cursor-pointer max-md:h-11 max-md:px-6">
                      Show more
                    </button>
                  ) : (
                    <span>
                      That&apos;s all {total}.{" "}
                      {tab !== "matches" ? (
                        <Link href={tabHref("/jobs/matches")} className="font-semibold text-primary hover:underline">
                          See matches
                        </Link>
                      ) : (
                        counts.maybeCount > 0 && (
                          <Link href={tabHref("/jobs/maybe")} className="font-semibold text-primary hover:underline">
                            See Maybe
                          </Link>
                        )
                      )}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        <section className="hidden min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs lg:flex lg:flex-col">
          {selected ? (
            <JobDetailView
              key={selected.job_id}
              initialJob={selected}
              variant="pane"
              onJobChange={updateJob}
              onApplied={removeJob}
              onPassed={removeJob}
              onMoved={onMoved}
              onRestored={onMoved}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-sm text-muted-foreground">
              <Sparkles className="mb-2 size-5 text-subtle-foreground" />
              Pick a job from the list to see the details.
            </div>
          )}
        </section>
      </div>

      <JobImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
    </div>
  );
}
