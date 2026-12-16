"use client";

import { CalendarPlus, MessageSquareReply, MessageCircleQuestion, Trash2, UserX } from "lucide-react";
import type { Job, StepFeeling } from "@/types";
import { FEELING_META, type NextAction } from "@/lib/applied-status";
import FloatingMenu, { MenuDivider, MenuItem, MenuLabel } from "./FloatingMenu";
import type { TrackerActions } from "./types";

/** The one most useful button for an application right now. */
export default function SmartAction({
  job,
  action,
  actions,
  size = "row",
}: {
  job: Job;
  action: NextAction;
  actions: TrackerActions;
  size?: "row" | "panel";
}) {
  const base =
    size === "row"
      ? "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
      : "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50";
  const primary = `${base} bg-primary text-primary-foreground shadow-sm hover:bg-primary/90`;
  const soft = `${base} border border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised`;
  // In the list, follow-ups are common, so keep them calm; the detail panel uses the strong style.
  const followUp =
    size === "row"
      ? `${base} border border-warning-border bg-warning-soft text-warning-soft-foreground hover:bg-warning/15`
      : primary;
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  switch (action.kind) {
    case "review":
      return (
        <FloatingMenu
          triggerLabel="How did it go?"
          triggerClassName={primary}
          trigger={
            <>
              <MessageCircleQuestion className="size-4" />
              How did it go?
            </>
          }
          width={220}
          height={200}
        >
          {(close) => (
            <>
              <MenuLabel>How did it go?</MenuLabel>
              {(Object.keys(FEELING_META) as StepFeeling[]).map((f) => (
                <MenuItem
                  key={f}
                  onSelect={() => {
                    close();
                    void actions.reviewStep(job, action.step.id, f);
                  }}
                >
                  <span aria-hidden>{FEELING_META[f].emoji}</span>
                  {FEELING_META[f].label}
                </MenuItem>
              ))}
              <MenuDivider />
              <MenuItem
                danger
                onSelect={() => {
                  close();
                  void actions.deleteStep(job, action.step.id);
                }}
              >
                <Trash2 className="size-4" />
                It didn&apos;t happen
              </MenuItem>
            </>
          )}
        </FloatingMenu>
      );
    case "follow_up":
      return (
        <button type="button" onClick={stop(() => void actions.followedUp(job))} className={followUp}>
          <MessageSquareReply className="size-4" />I followed up
        </button>
      );
    case "suggest_no_response":
      return (
        <button
          type="button"
          onClick={stop(() => void actions.moveTo(job, "no_response"))}
          className={soft}
          title={`No reply in ${action.waitingDays} days. Close it as No response?`}
        >
          <UserX className="size-4 text-orange" />
          No response?
        </button>
      );
    case "upcoming":
    case "waiting":
      return (
        <button type="button" onClick={stop(() => actions.openAddStep(job))} className={soft}>
          <CalendarPlus className="size-4 text-primary" />
          Add step
        </button>
      );
    default:
      return null;
  }
}
