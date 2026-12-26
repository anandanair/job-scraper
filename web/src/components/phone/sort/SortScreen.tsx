"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Heart, ThumbsDown, Undo2 } from "lucide-react";
import type { HabitState, Job } from "@/types";
import { useTellUsWhy } from "@/components/jobs/pass/PassReasonDialog";
import { useTriageActions } from "@/components/home/useTriageActions";
import LimitNotes from "@/components/jobs/LimitNotes";
import Points from "@/components/phone/Points";
import PhoneHeader, { PhoneActionBar, phonePrimary, useGoBack } from "@/components/phone/PhoneHeader";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { markHomeChanged, sortedJobs } from "@/lib/home-refresh";
import { realValue, shortSalary } from "@/lib/job-format";
import { DRAG_START_PX, swipeAction, type SwipeAction } from "@/lib/swipe";
import { reasonsAgainst, reasonsFor } from "@/lib/scoring/explained";

const FLY_OUT_MS = 180;

const putBackInQueue = (job: Job) => void sortedJobs.delete(job.job_id);

type Decision = "keep" | "pass" | "later";

/** Phones: sort new matches by swiping (right keeps, left passes) or with the buttons. */
export default function SortScreen({
  initialJobs,
  initialHabitState,
}: {
  initialJobs: Job[];
  initialHabitState: HabitState;
}) {
  const [jobs, setJobs] = useState(() => initialJobs.filter((j) => !sortedJobs.has(j.job_id)));
  const [, setKept] = useState<Job[]>([]);
  const [, setHabitState] = useState(initialHabitState);
  const [leaving, setLeaving] = useState<Decision | null>(null);
  const [keptCount, setKeptCount] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goBack = useGoBack("/");
  const tellUsWhy = useTellUsWhy();
  const { undoRecord, keep, pass, later, undo } = useTriageActions({
    setSprintJobs: setKept,
    setTriageJobs: setJobs,
    setHabitState,
    undoWith: "button",
    onNotSaved: putBackInQueue,
  });

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const job = jobs[0];
  const passed = undoRecord?.type === "pass" ? undoRecord.job : null;

  const decide = (decision: Decision) => {
    if (!job || leaving) return;
    setLeaving(decision);
    // Let the card fly off before the next one takes its place.
    timer.current = setTimeout(() => {
      setLeaving(null);
      sortedJobs.add(job.job_id);
      markHomeChanged();
      if (decision === "keep") {
        setKeptCount((n) => n + 1);
        void keep(job);
      } else if (decision === "pass") void pass(job, true);
      else void later(job, true);
    }, FLY_OUT_MS);
  };

  const undoLast = () => {
    if (!undoRecord || leaving) return;
    sortedJobs.delete(undoRecord.job.job_id);
    if (undoRecord.type === "keep") setKeptCount((n) => Math.max(0, n - 1));
    undo();
  };

  // Always takes its space, so the card doesn't jump when it appears.
  const passedLine = (
    <div role="status" className="flex h-11 shrink-0 items-center justify-center gap-1 px-4 text-sm text-muted-foreground">
      {passed && (
        <>
          <span className="truncate">Passed on {passed.job_title}</span>
          <button
            type="button"
            onClick={tellUsWhy(passed).onClick}
            className="h-11 shrink-0 rounded-full px-2 font-semibold text-primary active:bg-muted"
          >
            Tell us why
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col">
      <PhoneHeader
        title="Sort new jobs"
        subtitle={jobs.length > 0 ? `${jobs.length} left` : null}
        onBack={goBack}
        action={
          <button
            type="button"
            onClick={undoLast}
            disabled={!undoRecord}
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-foreground active:bg-muted disabled:opacity-40"
          >
            <Undo2 className="size-4" aria-hidden /> Undo
          </button>
        }
      />

      {job ? (
        <>
          <div className="min-h-0 flex-1 overflow-hidden p-3 pb-1">
            <SortCard key={job.job_id} job={job} leaving={leaving} onSwipe={decide} />
          </div>
          {passedLine}
          <PhoneActionBar className="grid grid-cols-3 gap-2">
            <DecisionButton label="Pass" icon={<ThumbsDown className="size-5" aria-hidden />} onClick={() => decide("pass")} />
            <DecisionButton label="Later" icon={<Clock className="size-5" aria-hidden />} onClick={() => decide("later")} />
            <DecisionButton label="Keep" icon={<Heart className="size-5" aria-hidden />} onClick={() => decide("keep")} main />
          </PhoneActionBar>
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center" role="status">
            <span className="mb-2 flex size-16 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="size-8" aria-hidden />
            </span>
            <h2 className="text-xl font-bold text-foreground">All sorted</h2>
            <p className="text-base text-muted-foreground text-pretty">
              {keptCount > 0
                ? `You kept ${keptCount} ${keptCount === 1 ? "job" : "jobs"}. ${keptCount === 1 ? "It's" : "They're"} on Home, ready to apply.`
                : "There are no new matches to look at right now."}
            </p>
          </div>
          {passedLine}
          <PhoneActionBar>
            <Link href="/" replace className={`${phonePrimary} w-full`}>
              {keptCount > 0 ? "Start applying" : "Done"}
            </Link>
          </PhoneActionBar>
        </>
      )}
    </div>
  );
}

function DecisionButton({
  label,
  icon,
  onClick,
  main = false,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  main?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-13 items-center justify-center gap-2 rounded-full text-base font-semibold ${
        main ? "bg-primary text-primary-foreground active:bg-primary/90" : "border border-border bg-card text-foreground active:bg-muted"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function SortCard({
  job,
  leaving,
  onSwipe,
}: {
  job: Job;
  leaving: Decision | null;
  onSwipe: (action: "keep" | "pass") => void;
}) {
  const router = useRouter();
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; at: number } | null>(null);
  const moved = useRef(false);
  const href = `/jobs/${encodeURIComponent(job.job_id)}?source=${encodeURIComponent("/sort")}`;

  const score = job.total_score ?? job.resume_score;
  const reasons = reasonsFor(job).slice(0, 3);
  const gaps = reasonsAgainst(job).slice(0, 2);
  const facts = [realValue(job.location), realValue(job.workplace_type), shortSalary(job)].filter(Boolean);

  const release = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    const from = start.current;
    start.current = null;
    setDragging(false);
    setDx(0);
    if (!from || cancelled) return;
    const action = swipeAction(e.clientX - from.x, e.currentTarget.offsetWidth, e.timeStamp - from.at);
    if (action) onSwipe(action);
  };

  const hint: SwipeAction = dx > 40 ? "keep" : dx < -40 ? "pass" : null;
  const showing = leaving === "keep" || leaving === "pass" ? leaving : hint;
  const transform =
    leaving === "keep"
      ? "translateX(120%) rotate(8deg)"
      : leaving === "pass"
        ? "translateX(-120%) rotate(-8deg)"
        : leaving === "later"
          ? "translateY(12%) scale(0.95)"
          : dx
            ? `translateX(${dx}px) rotate(${dx * 0.02}deg)`
            : undefined;

  return (
    <article
      aria-label={`${job.job_title} at ${job.company}`}
      onPointerDown={(e) => {
        if (leaving || !e.isPrimary) return;
        start.current = { x: e.clientX, at: e.timeStamp };
        moved.current = false;
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const next = e.clientX - start.current.x;
        if (!moved.current && Math.abs(next) < DRAG_START_PX) return;
        if (!moved.current) {
          moved.current = true;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        setDx(next);
      }}
      onPointerUp={(e) => release(e, false)}
      // The browser took over to scroll the card.
      onPointerCancel={(e) => release(e, true)}
      onClick={() => {
        if (!moved.current && !leaving) router.push(href);
      }}
      style={{
        transform,
        opacity: leaving === "later" ? 0 : undefined,
        transition: dragging ? "none" : `transform ${FLY_OUT_MS}ms ease-out, opacity ${FLY_OUT_MS}ms ease-out`,
        animation: "var(--animate-card-enter)",
      }}
      className="relative flex h-full touch-pan-y select-none flex-col overflow-y-auto overscroll-contain rounded-3xl border border-border/70 bg-card p-5 shadow-sm motion-reduce:transition-none!"
    >
      {showing && (
        <span
          aria-hidden
          className={`absolute top-5 z-10 rounded-full px-4 py-2 text-base font-bold shadow-sm ${
            showing === "keep"
              ? "left-5 bg-primary text-primary-foreground"
              : "right-5 bg-danger text-danger-foreground"
          }`}
        >
          {showing === "keep" ? "Keep" : "Pass"}
        </span>
      )}

      <div className="flex items-start justify-between gap-3">
        <span
          className={`flex size-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br text-sm font-bold ${getCompanyAvatarClass(job.company)}`}
          aria-hidden
        >
          {getCompanyInitials(job.company)}
        </span>
        {score != null && (
          <span className="text-right">
            <span className="block text-3xl font-extrabold leading-none tabular-nums text-foreground">{score}%</span>
            <span className="text-sm text-muted-foreground">match</span>
          </span>
        )}
      </div>

      <h2 className="mt-4 text-xl font-bold leading-snug text-foreground text-balance">
        <Link href={href} draggable={false} onClick={(e) => e.preventDefault()}>
          {job.job_title}
        </Link>
      </h2>
      <p className="mt-1 text-base font-medium text-foreground-secondary">{job.company}</p>
      {facts.length > 0 && <p className="mt-1 text-sm capitalize text-muted-foreground">{facts.join(" · ")}</p>}

      <div className="mt-5 flex flex-col gap-5">
        <LimitNotes job={job} large />
        {reasons.length > 0 && <Points kind="fit" items={reasons} />}
        {gaps.length > 0 && <Points kind="missing" items={gaps} />}
      </div>

      <p className="mt-auto pt-5 text-center text-sm font-medium text-muted-foreground">Tap to read the full job</p>
    </article>
  );
}
