"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import type { HeatCell } from "@/lib/analytics";
import { card, cardHint, cardTitle, formatDayKey, plural } from "./ui";

const LEVEL_CLASS: Record<0 | 1 | 2 | 3, string> = {
  0: "bg-surface-raised",
  1: "bg-primary/30",
  2: "bg-primary/65",
  3: "bg-primary",
};

const LEVEL_LABEL = ["None", "Some", "Goal met", "Double goal"];

/** Weeks hidden on small screens so the grid still fits without sideways scrolling. */
const MOBILE_WEEKS = 18;

interface ActivityHeatmapProps {
  grid: HeatCell[][];
  todayKey: string;
  dailyGoal: number;
  stats: { label: string; value: string }[];
}

export default function ActivityHeatmap({ grid, todayKey, dailyGoal, stats }: ActivityHeatmapProps) {
  const [active, setActive] = useState<HeatCell | null>(null);
  const today = grid.flat().find((c) => c.date === todayKey) ?? null;
  const shown = active ?? today;
  const total = grid.flat().reduce((n, c) => n + Math.max(0, c.count), 0);
  const hideBefore = grid.length - MOBILE_WEEKS;

  // Month label on the first week that starts in a new month.
  const monthLabels = grid.map((week, i) => {
    const month = week[0].date.slice(0, 7);
    if (i > 0 && grid[i - 1][0].date.slice(0, 7) === month) return null;
    if (i === 0 && week[0].date.slice(8) > "21") return null; // avoid a cramped first label
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  });

  return (
    <section className={`${card} p-5`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={cardTitle}>Your activity</h2>
          <p className={`${cardHint} mt-0.5`}>
            {plural(total, "application")} in the last {grid.length} weeks. Darker days mean you hit
            your goal of {dailyGoal}.
          </p>
        </div>
        <p
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-raised px-3 text-xs font-medium text-foreground-secondary tabular-nums"
          aria-live="polite"
        >
          <CalendarDays className="size-3.5 text-muted-foreground" />
          {shown
            ? `${shown.date === todayKey ? "Today" : formatDayKey(shown.date)} · ${plural(shown.count, "application")}`
            : "Point at a day"}
        </p>
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          {/* Month labels */}
          <div className="mb-1 flex gap-[3px] pl-7">
            {grid.map((week, i) => (
              <span
                key={week[0].date}
                className={`relative h-3 flex-1 ${i < hideBefore ? "hidden md:block" : ""}`}
              >
                {monthLabels[i] && (
                  <span className="absolute left-0 top-0 whitespace-nowrap text-[10px] font-medium text-subtle-foreground">
                    {monthLabels[i]}
                  </span>
                )}
              </span>
            ))}
          </div>

          <div className="flex gap-[3px]" onMouseLeave={() => setActive(null)}>
            {/* Weekday labels */}
            <div className="flex w-7 shrink-0 flex-col gap-[3px] pr-1 text-right text-[9px] font-medium leading-none text-subtle-foreground">
              {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d, i) => (
                <span key={i} className="flex min-h-0 flex-1 items-center justify-end">
                  {d}
                </span>
              ))}
            </div>

            {grid.map((week, i) => (
              <div
                key={week[0].date}
                className={`flex-1 flex-col gap-[3px] ${i < hideBefore ? "hidden md:flex" : "flex"}`}
              >
                {week.map((cell) =>
                  cell.level === -1 ? (
                    <span key={cell.date} className="aspect-square" aria-hidden />
                  ) : (
                    <button
                      key={cell.date}
                      type="button"
                      onMouseEnter={() => setActive(cell)}
                      onFocus={() => setActive(cell)}
                      onBlur={() => setActive(null)}
                      aria-label={`${formatDayKey(cell.date)}: ${plural(cell.count, "application")}`}
                      className={`aspect-square w-full rounded-[3px] transition-transform hover:scale-125 focus-visible:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                        LEVEL_CLASS[cell.level]
                      } ${cell.date === todayKey ? "ring-1 ring-foreground/60" : ""} ${
                        active?.date === cell.date ? "scale-125" : ""
                      }`}
                    />
                  ),
                )}
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] font-medium text-subtle-foreground">
            {([0, 1, 2, 3] as const).map((lvl) => (
              <span key={lvl} className="inline-flex items-center gap-1">
                <span className={`size-2.5 rounded-[3px] ${LEVEL_CLASS[lvl]}`} />
                <span className="mr-1.5">{LEVEL_LABEL[lvl]}</span>
              </span>
            ))}
          </div>
        </div>

        <dl className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:w-64 lg:grid-cols-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-surface-raised/70 px-3 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">{s.label}</dt>
              <dd className="mt-0.5 truncate text-base font-bold tabular-nums text-foreground">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
