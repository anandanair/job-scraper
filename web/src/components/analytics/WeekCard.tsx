import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { WeekSummary } from "@/lib/analytics";
import { card, cardHint, formatDayKey, plural } from "./ui";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export default function WeekCard({
  week,
  dailyGoal,
  todayKey,
}: {
  week: WeekSummary;
  dailyGoal: number;
  todayKey: string;
}) {
  const diff = week.thisWeek - week.lastWeek;
  const scaleMax = Math.max(dailyGoal * 1.5, ...week.days.map((d) => d.count), 1);
  const goalPct = (dailyGoal / scaleMax) * 100;
  const pastDays = week.days.filter((d) => !d.future).length;

  const trend =
    diff > 0
      ? { icon: ArrowUpRight, text: `${diff} more than last week`, cls: "bg-success-soft text-success-soft-foreground" }
      : diff < 0
        ? { icon: ArrowDownRight, text: `${-diff} fewer than last week`, cls: "bg-surface-raised text-muted-foreground" }
        : { icon: Minus, text: "Same as last week", cls: "bg-surface-raised text-muted-foreground" };
  const TrendIcon = trend.icon;

  return (
    <section className={`${card} flex flex-col p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">This week</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-5xl font-extrabold leading-none tracking-tight tabular-nums">
              {week.thisWeek}
            </span>
            <span className="text-sm font-semibold text-foreground-secondary">applied</span>
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ${trend.cls}`}
        >
          <TrendIcon className="size-3.5" />
          {trend.text}
        </span>
      </div>

      {/* Mon–Sun bars with the daily goal line */}
      <div className="relative mt-4 flex h-24 items-end gap-2" role="list" aria-label="Applications per day this week">
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border-strong"
          style={{ bottom: `${goalPct}%` }}
          aria-hidden
        >
          <span className="absolute -top-5 right-0 rounded-full bg-card px-1.5 text-[10px] font-medium text-subtle-foreground">
            Goal {dailyGoal}
          </span>
        </div>
        {week.days.map((day) => {
          const met = day.count >= dailyGoal;
          const isToday = day.date === todayKey;
          const h = (day.count / scaleMax) * 100;
          return (
            <div key={day.date} role="listitem" className="group relative flex h-full flex-1 flex-col justify-end">
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-inverse px-2 py-1 text-[11px] font-medium text-inverse-foreground opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                {formatDayKey(day.date)} · {day.future ? "coming up" : `${day.count} applied`}
              </span>
              <div
                aria-label={`${formatDayKey(day.date)}: ${day.count} applied`}
                className={`w-full rounded-md transition-all duration-500 group-hover:opacity-80 ${
                  day.future
                    ? "h-1.5 bg-surface-raised/60"
                    : day.count === 0
                      ? "h-1.5 bg-surface-raised"
                      : met
                        ? "bg-primary"
                        : "bg-primary/40"
                } ${isToday ? "ring-2 ring-primary/30 ring-offset-2 ring-offset-card" : ""}`}
                style={day.count > 0 ? { height: `${Math.max(h, 8)}%` } : undefined}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {week.days.map((day, i) => (
          <span
            key={day.date}
            className={`flex-1 text-center text-[10px] font-semibold ${
              day.date === todayKey ? "text-foreground" : "text-subtle-foreground"
            }`}
          >
            {DAY_LETTERS[i]}
          </span>
        ))}
      </div>

      <p className={`${cardHint} mt-auto pt-3`}>
        Goal met on{" "}
        <span className="font-semibold text-foreground-secondary">
          {week.goalDays} of {plural(pastDays, "day")}
        </span>{" "}
        so far
      </p>
    </section>
  );
}
