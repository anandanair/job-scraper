"use client";

import { Bell, CalendarPlus, MessageSquareReply } from "lucide-react";
import type { Job } from "@/types";
import {
  ACTIVE_STATUSES,
  APPLIED_STATUS_META,
  CLOSED_STATUSES,
  isActiveStatus,
} from "@/lib/applied-status";
import { MenuDivider, MenuItem, MenuLabel } from "./FloatingMenu";
import type { TrackerActions } from "./types";

/** Shared "⋯" menu content: quick actions + move to any stage. */
export default function StageMenuItems({
  job,
  actions,
  close,
  showQuickActions = true,
}: {
  job: Job;
  actions: TrackerActions;
  close: () => void;
  showQuickActions?: boolean;
}) {
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const active = isActiveStatus(job.status);

  return (
    <>
      {showQuickActions && active && (
        <>
          <MenuItem onSelect={run(() => actions.openAddStep(job))}>
            <CalendarPlus className="size-4 text-primary" />
            Add step
          </MenuItem>
          <MenuItem onSelect={run(() => void actions.followedUp(job))}>
            <MessageSquareReply className="size-4 text-info" />I followed up
          </MenuItem>
          <MenuItem onSelect={run(() => void actions.remindLater(job, 7))}>
            <Bell className="size-4 text-warning" />
            Remind me in 7 days
          </MenuItem>
          <MenuDivider />
        </>
      )}
      <MenuLabel>Move to</MenuLabel>
      {[...ACTIVE_STATUSES, ...CLOSED_STATUSES]
        .filter((s) => s !== job.status)
        .map((s) => (
          <MenuItem key={s} onSelect={run(() => void actions.moveTo(job, s))}>
            <span className={`size-2 rounded-full ${APPLIED_STATUS_META[s].dotClass}`} />
            {APPLIED_STATUS_META[s].label}
            {APPLIED_STATUS_META[s].closed && (
              <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-subtle-foreground">
                Closed
              </span>
            )}
          </MenuItem>
        ))}
    </>
  );
}
