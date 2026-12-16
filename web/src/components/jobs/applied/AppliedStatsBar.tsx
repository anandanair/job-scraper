"use client";

import { Bell } from "lucide-react";
import { AppliedStatusCounts } from "@/lib/supabase/queries";
import { APPLIED_STATUS_META, AppliedStatus } from "@/lib/applied-status";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";

interface AppliedStatsBarProps {
  counts: AppliedStatusCounts;
  activeFilter: string;
  onSelectFilter: (value: string) => void;
}

/** Status filter pills with counts: All · Applied · Interviewing · Offer · Rejected. */
export default function AppliedStatsBar({ counts, activeFilter, onSelectFilter }: AppliedStatsBarProps) {
  const pills: { key: string; label: string; value: number; dotClass?: string }[] = [
    { key: "all", label: "All", value: counts.total },
    ...(Object.keys(APPLIED_STATUS_META) as AppliedStatus[]).map((key) => ({
      key,
      label: APPLIED_STATUS_META[key].label,
      value: (counts as unknown as Record<string, number>)[key] ?? 0,
      dotClass: APPLIED_STATUS_META[key].dotClass,
    })),
  ];

  return (
    <div className="custom-scrollbar -mx-1 overflow-x-auto px-1 pb-0.5">
      <div className={segmentTrack} role="group" aria-label="Filter by status">
        {pills.map((pill) => {
          const active = activeFilter === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectFilter(pill.key)}
              className={`${segmentItem(active)} whitespace-nowrap`}
            >
              {pill.dotClass && <span className={`size-2 rounded-full ${pill.dotClass}`} />}
              {pill.label}
              <span
                className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                  active ? "bg-muted text-foreground-secondary" : "text-subtle-foreground"
                }`}
              >
                {pill.value}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Toggle to show only applications that need a follow-up. Hidden when none do. */
export function FollowUpBanner({
  count,
  active,
  onClick,
}: {
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={active ? "Show all applications" : "Show only applications to follow up on"}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
        active
          ? "border-warning bg-warning text-warning-foreground"
          : "border-warning-border bg-warning-soft text-warning-soft-foreground hover:bg-warning/15"
      }`}
    >
      <Bell className="size-3.5" />
      Follow up
      <span className="tabular-nums">{count}</span>
    </button>
  );
}
