import Link from "next/link";
import { ArrowRight, Flag, Send, Users } from "lucide-react";
import { nextMilestone } from "@/lib/analytics";
import { card, plural } from "./ui";

export default function TotalsCard({
  total,
  active,
  needsAction,
  upcomingSteps,
}: {
  total: number;
  active: number;
  needsAction: number;
  upcomingSteps: number;
}) {
  const { target, previous } = nextMilestone(total);
  const pct = Math.round(((total - previous) / Math.max(1, target - previous)) * 100);

  return (
    <section className={`${card} flex h-full flex-col p-5`}>
      <p className="text-xs font-semibold text-muted-foreground">All time</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-5xl font-extrabold leading-none tracking-tight tabular-nums">{total}</span>
        <span className="text-sm font-semibold text-foreground-secondary">
          {total === 1 ? "application" : "applications"}
        </span>
      </p>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground-secondary">
            <Flag className="size-3.5 text-primary" />
            Next goal: {target}
          </span>
          <span className="tabular-nums text-muted-foreground">{target - total} to go</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-raised">
          <div
            className="h-full rounded-full bg-linear-to-r from-primary/60 to-primary transition-all duration-700"
            style={{ width: `${Math.max(pct, total > 0 ? 4 : 0)}%` }}
          />
        </div>
      </div>

      <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
        <Link
          href="/jobs/applied"
          className="group rounded-xl bg-surface-raised/70 px-3 py-2.5 transition-colors hover:bg-muted"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <Send className="size-3.5 text-info" /> Still open
          </span>
          <span className="mt-0.5 block text-lg font-bold tabular-nums text-foreground">{active}</span>
        </Link>
        <Link
          href={needsAction > 0 ? "/jobs/applied?view=needs_action" : "/jobs/applied"}
          className={`group rounded-xl px-3 py-2.5 transition-colors ${
            needsAction > 0
              ? "bg-warning-soft/70 hover:bg-warning-soft"
              : "bg-surface-raised/70 hover:bg-muted"
          }`}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <Users className={`size-3.5 ${needsAction > 0 ? "text-warning" : "text-violet"}`} />
            {needsAction > 0 ? "Need you" : "Coming up"}
          </span>
          <span className="mt-0.5 flex items-center justify-between text-lg font-bold tabular-nums text-foreground">
            {needsAction > 0 ? needsAction : upcomingSteps}
            <ArrowRight className="size-3.5 text-subtle-foreground opacity-0 transition-opacity group-hover:opacity-100" />
          </span>
          <span className="sr-only">
            {needsAction > 0
              ? plural(needsAction, "application needs", "applications need") + " a follow-up or update"
              : plural(upcomingSteps, "upcoming step")}
          </span>
        </Link>
      </div>
    </section>
  );
}
