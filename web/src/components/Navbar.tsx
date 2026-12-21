"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Briefcase,
  Check,
  CheckSquare,
  Flame,
  Home,
  Menu,
  Settings,
  Sparkles,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { LiveActivityPill } from "@/components/activity/LiveActivity";
import {
  HABIT_CHANGED_EVENT,
  NEEDS_ACTION_EVENT,
  emitHabitChanged,
  type HabitSnapshot,
} from "@/lib/habit-events";

type SearchMode = "get_hired_fast" | "dream_hunter";

interface NavLinkItem {
  href: string;
  icon: LucideIcon;
  text: string;
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: "/", icon: Home, text: "Home" },
  { href: "/jobs", icon: Briefcase, text: "Jobs" },
  { href: "/jobs/applied", icon: CheckSquare, text: "Applied" },
  { href: "/analytics", icon: BarChart3, text: "Analytics" },
  { href: "/resume-studio", icon: Sparkles, text: "Resume Studio" },
];

function isItemActive(href: string, pathname: string) {
  switch (href) {
    case "/jobs":
      return pathname.startsWith("/jobs") && !pathname.startsWith("/jobs/applied");
    case "/jobs/applied":
      return pathname.startsWith("/jobs/applied");
    case "/analytics":
      return pathname.startsWith("/analytics");
    case "/resume-studio":
      return (
        pathname.startsWith("/resume-studio") ||
        pathname === "/profile" ||
        pathname === "/resume-style"
      );
    case "/settings":
      return pathname.startsWith("/settings");
    default:
      return pathname === href;
  }
}

const iconButton =
  "relative size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export default function Navbar() {
  const pathname = usePathname();
  const isSetup = pathname === "/setup" || pathname.startsWith("/setup/");

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [habit, setHabit] = useState<HabitSnapshot | null>(null);
  // Bumped when today's goal flips from not-done to done, to replay the celebration.
  const [celebrateKey, setCelebrateKey] = useState(0);
  const lastHabitRef = useRef<HabitSnapshot | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>("get_hired_fast");
  const [needsActionCount, setNeedsActionCount] = useState(0);

  const loadHabit = useCallback(() => {
    fetch("/api/home/habit")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        // Broadcast so the footer (and this navbar's listener) share one fetch.
        emitHabitChanged({
          dailyApplyGoal: data.dailyApplyGoal,
          appliedTodayCount: data.appliedTodayCount,
          habitState: data.habitState,
        });
        if (data.jobSearchMode) setSearchMode(data.jobSearchMode);
        if (typeof data.needsActionCount === "number") setNeedsActionCount(data.needsActionCount);
      })
      .catch(() => {});
  }, []);

  // Refresh today's progress on every page change and when the tab regains focus.
  useEffect(() => {
    if (isSetup) return;
    loadHabit();
  }, [isSetup, pathname, loadHabit]);

  useEffect(() => {
    if (isSetup) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") loadHabit();
    };
    const onHabitChanged = (e: Event) => {
      const next = (e as CustomEvent<HabitSnapshot>).detail;
      const prev = lastHabitRef.current;
      if (
        prev &&
        prev.appliedTodayCount < prev.dailyApplyGoal &&
        next.appliedTodayCount >= next.dailyApplyGoal
      ) {
        setCelebrateKey((k) => k + 1);
      }
      lastHabitRef.current = next;
      setHabit(next);
    };
    const onNeedsAction = (e: Event) => setNeedsActionCount((e as CustomEvent<number>).detail);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(HABIT_CHANGED_EVENT, onHabitChanged);
    window.addEventListener(NEEDS_ACTION_EVENT, onNeedsAction);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(HABIT_CHANGED_EVENT, onHabitChanged);
      window.removeEventListener(NEEDS_ACTION_EVENT, onNeedsAction);
    };
  }, [isSetup, loadHabit]);

  // Close the mobile menu on navigation (state adjusted during render) and on Escape.
  const [menuPathname, setMenuPathname] = useState(pathname);
  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setIsMenuOpen(false);
  }

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setIsMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isMenuOpen]);

  if (isSetup) return null;

  const isSettingsActive = isItemActive("/settings", pathname);

  return (
    <>
      <header className="relative z-50 shrink-0 border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <nav className="container mx-auto flex h-16 max-w-7xl items-center gap-3 px-4">
          {/* Logo */}
          <Link href="/" className="group flex shrink-0 items-center gap-2.5" aria-label="Shortlisted home">
            <Image
              src="/logo-mark.png"
              alt=""
              width={32}
              height={32}
              priority
              unoptimized
              className="size-8 rounded-lg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105"
            />
            <span className="text-[17px] font-bold tracking-tight text-foreground">Shortlisted</span>
          </Link>

          {/* Desktop navigation (hidden during first-time setup) */}
          {!isSetup && (
            <div className="hidden flex-1 justify-center md:flex">
              <DesktopNav pathname={pathname} badges={{ "/jobs/applied": needsActionCount }} />
            </div>
          )}

          {/* Right side */}
          <div className="ml-auto flex items-center gap-1">
            {!isSetup && (
              <>
                <LiveActivityPill />
                <TodayWidget habit={habit} celebrateKey={celebrateKey} />
                <ModeBadge mode={searchMode} />
                <span className="mx-1 hidden h-5 w-px bg-border md:block" aria-hidden />
              </>
            )}
            <ThemeToggle />
            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              aria-current={isSettingsActive ? "page" : undefined}
              className={`${iconButton} hidden ${isSetup ? "" : "md:inline-flex"} ${
                isSettingsActive ? "bg-surface-raised text-foreground" : ""
              }`}
            >
              <Settings className="size-[18px] transition-transform duration-500 hover:rotate-90" />
            </Link>
            <button
              type="button"
              onClick={() => setIsMenuOpen((v) => !v)}
              className={`${iconButton} ${isSetup ? "hidden" : "inline-flex"} md:hidden`}
              aria-label={isMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={isMenuOpen}
              aria-controls="mobile-nav"
            >
              {isMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </nav>
      </header>

      {/* Mobile menu */}
      <div
        className={`fixed inset-0 top-16 z-40 bg-black/20 backdrop-blur-sm transition-opacity duration-200 md:hidden ${
          isMenuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setIsMenuOpen(false)}
        aria-hidden
      />
      <div
        id="mobile-nav"
        className={`fixed inset-x-0 top-16 z-50 px-3 pt-2 transition-all duration-200 ease-out md:hidden ${
          isMenuOpen ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
        }`}
      >
        <div className="rounded-2xl border border-border bg-popover p-2 shadow-xl">
          <div className="grid grid-cols-2 gap-1.5">
            {[...NAV_ITEMS, { href: "/settings", icon: Settings, text: "Settings" }].map((item) => {
              const active = isItemActive(item.href, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-primary-soft text-primary-soft-foreground"
                      : "text-foreground-secondary hover:bg-muted"
                  }`}
                >
                  <Icon className={`size-[18px] ${active ? "text-primary" : "text-muted-foreground"}`} />
                  {item.text}
                  {item.href === "/jobs/applied" && needsActionCount > 0 && (
                    <span className="ml-auto">
                      <NavBadge count={needsActionCount} />
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
          <Link
            href="/settings?tab=dream"
            className="mt-2 flex items-center justify-between rounded-xl border border-border bg-muted/60 px-3 py-2.5 text-xs font-semibold text-foreground-secondary"
          >
            <span className="flex items-center gap-2">
              {searchMode === "dream_hunter" ? (
                <Flame className="size-4 text-warning" />
              ) : (
                <Zap className="size-4 text-success" />
              )}
              Mode: {searchMode === "dream_hunter" ? "Dream Hunter" : "Get Hired Fast"}
            </span>
            <span className="font-normal text-muted-foreground">Change &rarr;</span>
          </Link>
        </div>
      </div>
    </>
  );
}

/** Segmented pill nav with a sliding highlight under the active page. */
function DesktopNav({
  pathname,
  badges,
}: {
  pathname: string;
  /** Small counts shown on nav items, e.g. applications needing action. */
  badges: Record<string, number>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  // `animate` is false on the first measurement so the pill doesn't fly in from the left.
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    animate: boolean;
  } | null>(null);

  const activeHref = NAV_ITEMS.find((item) => isItemActive(item.href, pathname))?.href ?? null;

  useLayoutEffect(() => {
    const measure = () => {
      const el = activeHref ? itemRefs.current.get(activeHref) : null;
      setIndicator((prev) =>
        el ? { left: el.offsetLeft, width: el.offsetWidth, animate: prev !== null } : null,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [activeHref]);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/70 p-1"
    >
      <span
        aria-hidden
        className={`absolute inset-y-1 rounded-full bg-card shadow-sm ring-1 ring-border/60 ${
          indicator?.animate ? "transition-[left,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" : ""
        } ${indicator ? "opacity-100" : "opacity-0"}`}
        style={{ left: indicator?.left ?? 0, width: indicator?.width ?? 0 }}
      />
      {NAV_ITEMS.map((item) => {
        const active = item.href === activeHref;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            ref={(el) => {
              if (el) itemRefs.current.set(item.href, el);
              else itemRefs.current.delete(item.href);
            }}
            title={badges[item.href] ? `${item.text} · ${badges[item.href]} need you` : item.text}
            aria-current={active ? "page" : undefined}
            className={`group relative z-10 flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors lg:px-3.5 ${
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon
              className={`size-4 transition-colors ${
                active ? "text-primary" : "text-subtle-foreground group-hover:text-foreground-secondary"
              }`}
            />
            <span className="hidden lg:inline">{item.text}</span>
            {badges[item.href] > 0 && <NavBadge count={badges[item.href]} floating />}
          </Link>
        );
      })}
    </div>
  );
}

/** Count badge. `floating` pins it to the icon corner when the desktop nav shows icons only. */
function NavBadge({ count, floating = false }: { count: number; floating?: boolean }) {
  return (
    <span
      className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-[10px] font-bold tabular-nums text-warning-foreground ${
        floating ? "max-lg:absolute max-lg:-right-0.5 max-lg:-top-0.5" : ""
      }`}
      aria-label={`${count} need you`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Today's apply progress ring + streak — a constant nudge back to the daily goal. */
function TodayWidget({
  habit,
  celebrateKey,
}: {
  habit: HabitSnapshot | null;
  celebrateKey: number;
}) {
  if (!habit) {
    return <div className="h-9 w-[92px] animate-pulse rounded-full bg-muted" aria-hidden />;
  }

  const { appliedTodayCount: done, dailyApplyGoal: goal } = habit;
  const streak = habit.habitState?.current_streak ?? 0;
  const isGoalHit = done >= goal;
  const progress = Math.min(1, goal > 0 ? done / goal : 0);

  const radius = 9;
  const circumference = 2 * Math.PI * radius;

  const label = isGoalHit
    ? `Daily goal done: ${done} of ${goal} applied today. ${streak} day streak.`
    : `${done} of ${goal} applied today. ${streak} day streak. Click to keep going.`;

  return (
    <span className="relative inline-flex">
      {celebrateKey > 0 && (
        <span key={`sparks-${celebrateKey}`} className="pointer-events-none absolute left-4 top-1/2 z-10" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <span
              key={i}
              className={`goal-spark absolute -left-1 -top-1 size-2 rounded-full ${
                i % 2 ? "bg-success" : "bg-streak"
              }`}
              style={{ "--spark-angle": `${i * 45}deg` } as CSSProperties}
            />
          ))}
        </span>
      )}
      <Link
        key={celebrateKey}
        href="/"
        title={label}
        aria-label={label}
        className={`group flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-xs font-bold tabular-nums transition-all hover:shadow-sm ${
          celebrateKey > 0 ? "goal-pulse" : ""
        } ${
          isGoalHit
            ? "border-success-border bg-success-soft text-success-soft-foreground"
            : "border-border bg-card text-foreground hover:border-primary-border"
        }`}
      >
        <span className="relative inline-flex size-6 items-center justify-center">
          <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="12" cy="12" r={radius} fill="none" strokeWidth="3" className="stroke-border" />
            <circle
              cx="12"
              cy="12"
              r={radius}
              fill="none"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
              className={`transition-[stroke-dashoffset] duration-700 ease-out ${
                isGoalHit ? "stroke-success" : "stroke-primary"
              }`}
            />
          </svg>
          {isGoalHit && <Check className="size-3 text-success" strokeWidth={3.5} />}
        </span>
        <span key={done} style={{ animation: "var(--animate-pop-in)" }}>
          {done}/{goal}
        </span>
        <span className="h-3.5 w-px bg-border" aria-hidden />
        <span
          className={`flex items-center gap-0.5 ${
            streak > 0 ? "text-streak-soft-foreground" : "text-muted-foreground"
          }`}
        >
          <Flame
            className={`size-3.5 transition-transform group-hover:scale-110 ${
              streak > 0 ? "fill-streak/40 text-streak" : "text-subtle-foreground"
            }`}
          />
          {streak}
        </span>
      </Link>
    </span>
  );
}

function ModeBadge({ mode }: { mode: SearchMode }) {
  const isDream = mode === "dream_hunter";
  const title = isDream
    ? "Dream Hunter mode: jobs are scored on fit and your dream-job checklist. Click to change."
    : "Get Hired Fast mode: jobs are scored on how well you qualify. Click to change.";
  return (
    <Link
      href="/settings?tab=dream"
      title={title}
      aria-label={title}
      className={`hidden h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors md:inline-flex ${
        isDream
          ? "text-warning-soft-foreground hover:bg-warning-soft"
          : "text-success-soft-foreground hover:bg-success-soft"
      }`}
    >
      {isDream ? <Flame className="size-4 text-warning" /> : <Zap className="size-4 text-success" />}
      <span className="hidden xl:inline">{isDream ? "Dream Hunter" : "Fast Hire"}</span>
    </Link>
  );
}
