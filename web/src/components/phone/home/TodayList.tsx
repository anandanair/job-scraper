"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight, Flame, Layers, Sparkles } from "lucide-react";
import { useLiveActivity } from "@/components/activity/LiveActivity";
import { HideDuringFirstRun } from "@/components/home/SetupFollowUp";
import ReportButton from "@/components/queue/ReportButton";
import FindJobsButton from "@/components/phone/FindJobsButton";
import { fetchApplyStatus } from "@/lib/apply/actions";
import {
  clearApplyProgress,
  NO_PROGRESS,
  readApplyProgress,
  subscribeApplyProgress,
  type ApplyProgressEntry,
} from "@/lib/apply/progress";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { takeHomeChanged } from "@/lib/home-refresh";

/** One job as the Today list shows it. */
export interface TodayJob {
  id: string;
  title: string;
  company: string;
  note?: string | null;
}

interface TodayListProps {
  goal: number;
  appliedToday: number;
  streak: number;
  toSort: number;
  ready: TodayJob[];
  followUps: TodayJob[];
  /** False when the page already offers a job search above. */
  offerSearch: boolean;
}

const SHOWN = 3;
const OPEN_STATUSES = ["new", "tailored", "resume_generated"];

/** Phones: Home as a short list of what to do today. Each row opens its own screen. */
export default function TodayList({ goal, appliedToday, streak, toSort, ready, followUps, offerSearch }: TodayListProps) {
  const router = useRouter();
  const started = useSyncExternalStore(subscribeApplyProgress, readApplyProgress, () => NO_PROGRESS);
  const startedIds = started.map((e) => e.jobId);
  const readyLeft = ready.filter((j) => !startedIds.includes(j.id));

  useEffect(() => {
    if (takeHomeChanged()) router.refresh();
  }, [router]);

  // A search just ended: show what it found.
  const { searching } = useLiveActivity();
  const wasSearching = useRef(false);
  useEffect(() => {
    if (wasSearching.current && !searching) router.refresh();
    wasSearching.current = searching;
  }, [searching, router]);

  // Drop applications that were finished or passed on somewhere else, like the computer.
  const idKey = startedIds.slice().sort().join("\n");
  useEffect(() => {
    if (!idKey) return;
    const ids = idKey.split("\n");
    fetchApplyStatus(ids)
      .then((jobs) => {
        const open = jobs.filter((j) => j.is_active && j.is_interested !== false && OPEN_STATUSES.includes(j.status ?? ""));
        clearApplyProgress(...ids.filter((id) => !open.some((j) => j.job_id === id)));
      })
      .catch(() => {});
  }, [idKey]);

  const nothing = started.length === 0 && toSort === 0 && readyLeft.length === 0 && followUps.length === 0;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 px-1.5 pb-6 pt-2 md:hidden">
      <GoalCard goal={goal} appliedToday={appliedToday} streak={streak} />

      {started.length > 0 && (
        <Section title="Continue">
          {started.slice(0, SHOWN).map((e) => (
            <JobLink key={e.jobId} href={applyHref(e.jobId)} title={e.title} company={e.company} note={continueNote(e)} />
          ))}
        </Section>
      )}

      {toSort > 0 && (
        <Link
          href="/sort"
          className="flex min-h-18 items-center gap-3.5 rounded-2xl bg-primary px-4 text-primary-foreground shadow-xs active:bg-primary/90"
        >
          <Layers className="size-6 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">Sort new jobs</span>
            <span className="block text-sm opacity-90">
              {toSort} {toSort === 1 ? "match" : "matches"} to look at
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0" aria-hidden />
        </Link>
      )}

      {readyLeft.length > 0 && <ExpandingSection title="Ready to apply" jobs={readyLeft} />}

      {followUps.length > 0 && (
        <Section title="Follow up" count={followUps.length} moreHref="/jobs/applied?view=needs_action">
          {followUps.slice(0, SHOWN).map((j) => (
            <JobLink key={j.id} href="/jobs/applied?view=needs_action" title={j.title} company={j.company} note={j.note} />
          ))}
        </Section>
      )}

      {nothing && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/70 bg-card px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <h2 className="text-lg font-bold text-foreground">You&apos;re all caught up</h2>
          <p className="text-sm text-muted-foreground text-pretty">Nothing to sort, send or follow up on right now.</p>
          {offerSearch && <FindJobsButton className="mt-1" />}
        </div>
      )}

      {!nothing && offerSearch && <FindJobsButton quiet className="w-full" />}
    </div>
  );
}

const applyHref = (id: string) => `/jobs/${encodeURIComponent(id)}/apply`;

function continueNote(e: ApplyProgressEntry): string {
  if (e.openedForm) return "Form opened. Did you send it?";
  if (e.tailoringSince) return "Making your resume";
  return "Started";
}

function GoalCard({ goal, appliedToday, streak }: { goal: number; appliedToday: number; streak: number }) {
  const done = appliedToday >= goal;
  return (
    <section aria-label="Today" className="px-1">
      <div className="flex min-h-11 items-center gap-2">
        <h1 className="min-w-0 flex-1 text-xl font-bold tracking-tight text-foreground">
          {done ? "Daily goal done!" : `${appliedToday} of ${goal} applied today`}
        </h1>
        {streak > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-streak-soft-foreground">
            <Flame className="size-4 fill-streak/40 text-streak" aria-hidden />
            {streak} {streak === 1 ? "day" : "days"}
          </span>
        )}
        <HideDuringFirstRun>
          <ReportButton look="phone" />
        </HideDuringFirstRun>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${done ? "bg-success" : "bg-primary"}`}
          style={{ width: `${Math.min(100, goal > 0 ? (appliedToday / goal) * 100 : 0)}%` }}
        />
      </div>
    </section>
  );
}

function ExpandingSection({ title, jobs }: { title: string; jobs: TodayJob[] }) {
  const [all, setAll] = useState(false);
  return (
    <Section title={title} count={jobs.length} onMore={all || jobs.length <= SHOWN ? undefined : () => setAll(true)}>
      {(all ? jobs : jobs.slice(0, SHOWN)).map((j) => (
        <JobLink key={j.id} href={applyHref(j.id)} title={j.title} company={j.company} note={j.note} />
      ))}
    </Section>
  );
}

function Section({
  title,
  count,
  moreHref,
  onMore,
  children,
}: {
  title: string;
  count?: number;
  moreHref?: string;
  onMore?: () => void;
  children: React.ReactNode;
}) {
  const more = "-my-2 inline-flex h-11 items-center px-2 text-sm font-semibold text-primary";
  return (
    <section>
      <div className="mb-2 flex min-h-7 items-center justify-between px-1">
        <h2 className="text-base font-semibold text-foreground">
          {title}
          {count !== undefined && <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{count}</span>}
        </h2>
        {moreHref && (
          <Link href={moreHref} className={more}>
            See all
          </Link>
        )}
        {onMore && (
          <button type="button" onClick={onMore} className={more}>
            Show all
          </button>
        )}
      </div>
      <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">{children}</ul>
    </section>
  );
}

function JobLink({ href, title, company, note }: { href: string; title: string; company: string; note?: string | null }) {
  return (
    <li>
      <Link href={href} className="flex min-h-17 items-center gap-3 px-3.5 py-2.5 active:bg-muted">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-xs font-bold ${getCompanyAvatarClass(company)}`}
          aria-hidden
        >
          {getCompanyInitials(company)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-foreground">{title}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {company}
            {note && ` · ${note}`}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
      </Link>
    </li>
  );
}
