"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bug, CircleCheck, Flame, Github, Target } from "lucide-react";
import { HABIT_CHANGED_EVENT, type HabitSnapshot } from "@/lib/habit-events";
import { hasPendingUpdate, useUpdateStatus } from "@/lib/app-update-client";

const REPO_URL = "https://github.com/anandanair/shortlisted";

const linkClass =
  "inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export default function Footer() {
  const pathname = usePathname();
  const isSetup = pathname === "/setup" || pathname.startsWith("/setup/");

  const [habit, setHabit] = useState<HabitSnapshot | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const updateStatus = useUpdateStatus(!isSetup);
  const updateReady = hasPendingUpdate(updateStatus);

  // Today's progress comes from the navbar's fetch (and Home's live updates).
  useEffect(() => {
    const onHabitChanged = (e: Event) => setHabit((e as CustomEvent<HabitSnapshot>).detail);
    window.addEventListener(HABIT_CHANGED_EVENT, onHabitChanged);
    return () => window.removeEventListener(HABIT_CHANGED_EVENT, onHabitChanged);
  }, []);

  useEffect(() => {
    if (isSetup) return;
    let active = true;
    fetch("/api/system/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.version) setVersion(String(data.version).replace(/^v/i, ""));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSetup]);

  if (isSetup) return null;

  return (
    <footer className="max-md:hidden shrink-0 border-t border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="container mx-auto flex h-10 max-w-7xl items-center gap-3 px-4 text-xs text-muted-foreground">
        {/* Brand */}
        <Link href="/" className="group flex shrink-0 items-center gap-2" aria-label="Shortlisted home">
          <Image
            src="/logo-mark.png"
            alt=""
            width={18}
            height={18}
            unoptimized
            className="size-[18px] rounded-[5px] opacity-80 grayscale-[30%] transition group-hover:opacity-100 group-hover:grayscale-0"
          />
          <span className="font-semibold text-foreground-secondary">Shortlisted</span>
          <span className="hidden text-subtle-foreground sm:inline">© {new Date().getFullYear()}</span>
        </Link>

        {/* Today's nudge */}
        <div className="hidden flex-1 justify-center md:flex">
          <HabitNudge habit={habit} />
        </div>

        {/* Links */}
        <div className="ml-auto flex items-center gap-0.5 md:ml-0">
          {version && (
            <Link
              href="/whats-new"
              title={
                updateReady
                  ? `Shortlisted ${updateStatus?.latestRelease?.version} is ready to install`
                  : "See what's new"
              }
              className={linkClass}
            >
              <span className="font-mono text-[11px] tabular-nums">v{version}</span>
              {updateReady && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-1.5 py-px text-[11px] font-semibold text-primary-soft-foreground">
                  <span className="relative flex size-1.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                  </span>
                  Update
                </span>
              )}
            </Link>
          )}
          <a
            href={`${REPO_URL}/issues/new`}
            target="_blank"
            rel="noopener noreferrer"
            title="Report a problem"
            className={linkClass}
          >
            <Bug className="size-3.5" />
            <span className="hidden sm:inline">Report a problem</span>
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Shortlisted on GitHub"
            aria-label="Shortlisted on GitHub"
            className={linkClass}
          >
            <Github className="size-3.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}

/** One plain line about today's goal, so every page points back to applying. */
function HabitNudge({ habit }: { habit: HabitSnapshot | null }) {
  if (!habit) return null;

  const { appliedTodayCount: done, dailyApplyGoal: goal } = habit;
  const streak = habit.habitState?.current_streak ?? 0;
  const left = Math.max(0, goal - done);
  const jobs = (n: number) => `${n} job${n === 1 ? "" : "s"}`;

  let icon = <Target className="size-3.5 text-primary" />;
  let text: string;
  if (left === 0) {
    icon = <CircleCheck className="size-3.5 text-success" />;
    text = streak > 1 ? `Today's goal done. ${streak} days in a row!` : "Today's goal done. Nice work!";
  } else if (done === 0 && streak > 0) {
    icon = <Flame className="size-3.5 fill-streak/40 text-streak" />;
    text = `Apply to ${jobs(goal)} today to keep your ${streak}-day streak`;
  } else if (done === 0) {
    text = `Today's goal: apply to ${jobs(goal)}`;
  } else {
    text = `${left} more to reach today's goal`;
  }

  return (
    <Link
      href="/"
      key={`${done}/${goal}`}
      style={{ animation: "var(--animate-pop-in)" }}
      className={`${linkClass} font-medium text-foreground-secondary`}
    >
      {icon}
      {text}
    </Link>
  );
}
