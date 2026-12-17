import Link from "next/link";
import { ArrowRight, Check, Flame, Heart, Trophy } from "lucide-react";
import type { HabitState } from "@/types";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import { formatDayKey, plural } from "./ui";

interface StreakCardProps {
  habitState: HabitState;
  dailyGoal: number;
  appliedToday: number;
  /** Last 7 days, oldest first, ending today. */
  lastSevenDays: { date: string; count: number }[];
}

export default function StreakCard({
  habitState,
  dailyGoal,
  appliedToday,
  lastSevenDays,
}: StreakCardProps) {
  const { maxLives } = GAMIFICATION_CONFIG.lives;
  const streak = habitState.current_streak;
  const goalDone = appliedToday >= dailyGoal;
  const pct = Math.min(100, Math.round((appliedToday / Math.max(1, dailyGoal)) * 100));
  const frozen = new Set(habitState.frozen_dates ?? []);

  return (
    <section className="relative flex flex-col overflow-hidden rounded-2xl border border-hero-streak-border bg-linear-to-br from-hero-streak-start via-hero-streak-mid to-hero-streak-end p-5 text-foreground shadow-xs">
      <Flame
        aria-hidden
        className="pointer-events-none absolute -bottom-10 -right-8 size-40 -rotate-12 fill-streak/8 text-streak/10"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-streak-soft-foreground">Your streak</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-5xl font-extrabold leading-none tracking-tight tabular-nums">
              {streak}
            </span>
            <span className="text-sm font-semibold text-foreground-secondary">
              {streak === 1 ? "day" : "days"}
            </span>
          </p>
          <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
            <Trophy className="size-3.5" />
            Best: {plural(habitState.longest_streak, "day")}
          </p>
        </div>
        <span
          className="flex items-center gap-0.5 rounded-full bg-card/70 px-2 py-1 backdrop-blur-sm"
          title={`${habitState.lives} of ${maxLives} streak lives. A life saves your streak on a day you miss.`}
        >
          {Array.from({ length: maxLives }, (_, i) => (
            <Heart
              key={i}
              className={`size-3.5 ${i < habitState.lives ? "fill-danger text-danger" : "text-subtle-foreground"}`}
            />
          ))}
          <span className="sr-only">
            {habitState.lives} of {maxLives} streak lives
          </span>
        </span>
      </div>

      {/* Last 7 days */}
      <ol className="relative mt-4 flex justify-between gap-1" aria-label="Last 7 days">
        {lastSevenDays.map((day, i) => {
          const isToday = i === lastSevenDays.length - 1;
          const applied = day.count > 0;
          const saved = !applied && frozen.has(day.date);
          return (
            <li key={day.date} className="flex flex-1 flex-col items-center gap-1">
              <span
                title={`${formatDayKey(day.date)}: ${
                  applied ? plural(day.count, "application") : saved ? "saved by a life" : "no applications"
                }`}
                className={`flex size-8 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-transform ${
                  applied
                    ? "bg-streak text-streak-foreground shadow-sm"
                    : saved
                      ? "bg-danger-soft text-danger"
                      : isToday
                        ? "border-2 border-dashed border-streak/70 bg-card/80"
                        : "border border-streak-border/60 bg-card/80 text-subtle-foreground"
                }`}
              >
                {applied ? (
                  <Flame className="size-4 fill-streak-foreground/30" />
                ) : saved ? (
                  <Heart className="size-3.5 fill-danger" />
                ) : null}
              </span>
              <span
                className={`text-[10px] font-semibold ${isToday ? "text-foreground" : "text-subtle-foreground"}`}
              >
                {isToday ? "Today" : formatDayKey(day.date).slice(0, 2)}
              </span>
            </li>
          );
        })}
      </ol>

      {/* Today */}
      <div className="relative mt-auto pt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground-secondary">
            {appliedToday} of {dailyGoal} applied today
          </span>
          {goalDone ? (
            <span className="inline-flex items-center gap-1 font-semibold text-success">
              <Check className="size-3.5" /> Goal done
            </span>
          ) : (
            <Link
              href="/"
              className="inline-flex items-center gap-1 font-semibold text-streak-soft-foreground hover:underline"
            >
              Apply now <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-card/70">
          <div
            className="h-full rounded-full bg-streak transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </section>
  );
}
