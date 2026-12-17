"use client";

import { AlertCircle, CalendarClock, MoreHorizontal } from "lucide-react";
import type { Job } from "@/types";
import { getCompanyAvatarClass, getCompanyInitials, getNextAction, getStatusMeta, needsAction } from "@/lib/applied-status";
import { iconPill } from "@/components/shared/surfaces";
import FloatingMenu from "./FloatingMenu";
import SmartAction from "./SmartAction";
import StageMenuItems from "./StageMenuItems";
import { describeJourney } from "./journey-text";
import type { TrackerActions } from "./types";

/** One application in the tracker list. Clicking the row selects it. */
export default function TrackerRow({
  job,
  now,
  selected,
  busy,
  actions,
  onSelect,
}: {
  job: Job;
  now: number;
  selected: boolean;
  busy: boolean;
  actions: TrackerActions;
  onSelect: () => void;
}) {
  const meta = getStatusMeta(job.status);
  const action = getNextAction(job, now);
  const urgent = needsAction(job, now);
  const journey = describeJourney(job, now);

  return (
    <li
      className={`group relative border-b border-border/60 transition-colors last:border-b-0 ${
        selected ? "bg-primary-soft/50" : "hover:bg-muted/40"
      } ${busy ? "opacity-60" : ""}`}
    >
      {selected && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" />}
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        aria-current={selected ? "true" : undefined}
        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40"
      >
        <span
          className={`relative flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-xs font-bold ${getCompanyAvatarClass(
            job.company
          )}`}
        >
          {getCompanyInitials(job.company)}
          {urgent && (
            <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-warning ring-2 ring-card" title="Needs action" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{job.job_title}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate font-semibold text-foreground-secondary">{job.company}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex shrink-0 items-center gap-1">
              <span className={`size-1.5 rounded-full ${meta.dotClass}`} />
              {meta.label}
            </span>
          </p>
          <p
            className={`mt-1 flex items-center gap-1 truncate text-xs font-medium ${
              urgent ? "text-warning-soft-foreground" : "text-muted-foreground"
            }`}
          >
            {action.kind === "upcoming" ? (
              <CalendarClock className="size-3.5 shrink-0 text-violet" />
            ) : urgent ? (
              <AlertCircle className="size-3.5 shrink-0" />
            ) : null}
            <span className="truncate">{journey}</span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <div className="max-sm:hidden">
            <SmartAction job={job} action={action} actions={actions} />
          </div>
          <FloatingMenu
            triggerLabel="More actions"
            triggerClassName={`${iconPill} size-8 opacity-70 group-hover:opacity-100`}
            trigger={<MoreHorizontal className="size-4" />}
            height={380}
          >
            {(close) => <StageMenuItems job={job} actions={actions} close={close} />}
          </FloatingMenu>
        </div>
      </div>
    </li>
  );
}
