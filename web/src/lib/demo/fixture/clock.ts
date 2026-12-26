import { startOfTodayIso } from "@/lib/daily-limits";
import { getLocalDateKey } from "@/lib/daily-sprint";

/** The demo persona's time zone (Singapore). */
export const DEMO_TIMEZONE = "Asia/Singapore";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Dates relative to the moment the demo is seeded, so sample data always looks fresh
 * ("posted 5 hours ago", "interview in 2 days").
 */
export interface DemoClock {
  now: Date;
  iso(): string;
  hoursAgo(h: number): string;
  daysAgo(d: number, hourOfDay?: number): string;
  hoursFromNow(h: number): string;
  daysFromNow(d: number, hourOfDay?: number): string;
  /** A time today in the demo time zone: 0 is midnight, 1 is now. */
  today(share: number): string;
  /** An hour of an earlier day in the demo time zone. */
  dayAt(daysAgo: number, hour: number): string;
  /** YYYY-MM-DD in the demo time zone, `d` days ago (0 = today). */
  dateKey(daysAgo?: number): string;
}

export function makeDemoClock(now: Date = new Date()): DemoClock {
  const at = (ms: number) => new Date(ms).toISOString();
  const shiftDays = (d: number, hourOfDay?: number) => {
    const date = new Date(now.getTime() + d * DAY);
    if (hourOfDay !== undefined) date.setUTCHours(hourOfDay, 0, 0, 0);
    return date.toISOString();
  };
  const midnight = Date.parse(startOfTodayIso(DEMO_TIMEZONE, now));
  return {
    now,
    iso: () => now.toISOString(),
    hoursAgo: (h) => at(now.getTime() - h * HOUR),
    daysAgo: (d, hourOfDay) => shiftDays(-d, hourOfDay),
    hoursFromNow: (h) => at(now.getTime() + h * HOUR),
    daysFromNow: (d, hourOfDay) => shiftDays(d, hourOfDay),
    today: (share) => at(midnight + (now.getTime() - midnight) * share),
    dayAt: (d, hour) => at(midnight - d * DAY + hour * HOUR),
    dateKey: (daysAgo = 0) => getLocalDateKey(new Date(now.getTime() - daysAgo * DAY), DEMO_TIMEZONE),
  };
}

/** Stable UUIDs for demo rows, so links between tables are fixed and readable in tests. */
export function demoUuid(kind: "settings" | "resume" | "style" | "tailored" | "cover" | "prep" | "question" | "answer" | "run" | "plan" | "interview" | "queue", n: number): string {
  const prefix: Record<typeof kind, string> = {
    settings: "1",
    resume: "2",
    style: "3",
    tailored: "4",
    cover: "5",
    prep: "6",
    question: "7",
    answer: "8",
    run: "9",
    plan: "a",
    interview: "b",
    queue: "c",
  };
  return `de300000-0000-4000-8000-${prefix[kind]}${n.toString(16).padStart(11, "0")}`;
}

/** Small deterministic PRNG (mulberry32): the same filler jobs on every reset. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
