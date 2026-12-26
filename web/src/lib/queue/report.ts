import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import type { PlanSourceId } from "@/lib/plan/types";
import { friendlyRunError } from "@/lib/setup/firstRun";
import { FIRST_RUN_SITE_LABELS } from "@/lib/setup/firstRunProgress";
import { inWrongPlace, PROMISING_TITLE, STRONG_TITLE } from "./next";
import { localDay } from "./linkedin-limit";
import { siteOf } from "./sites";
import { QUEUE_DAYS, readAll } from "./store";
import type { QueueRow } from "./types";

/** What one day brought: everything comes from the queue, so it always adds up. */

const DAY_MS = 86_400_000;
export const REPORT_DAYS = QUEUE_DAYS;
export const LIST_SIZE = 20;

export interface DayCounts {
  /** New jobs the sites showed. */
  found: number;
  /** Pages opened. */
  opened: number;
  good: number;
  maybe: number;
  no: number;
  closed: number;
  failed: number;
}

export interface DayReport {
  /** The date in the user's time zone, e.g. "2026-12-26". */
  day: string;
  counts: DayCounts;
  sites: { id: PlanSourceId; label: string; counts: DayCounts }[];
  kinds: { id: string | null; name: string; counts: DayCounts }[];
  /** Low-ranked titles that were read as a test, and how many of them were good. */
  test: { read: number; good: number };
  problems: string[];
}

export type ReportList = "left_out" | "waiting";

export interface ReportRow {
  id: string;
  listingId: string;
  title: string;
  company: string | null;
  location: string | null;
  url: string | null;
  score: number | null;
  /** Why it was left out, or why it still waits. */
  note: string;
  /** It is on the user's list already. */
  onList: boolean;
}

/** From midnight to midnight in the user's time zone. `back` 0 is today, 1 is yesterday. */
export function dayBounds(timezone: string | null | undefined, back: number, now: Date = new Date()): { start: string; end: string } {
  const today = Date.parse(startOfTodayIso(timezone, now));
  // Aimed at noon, because a day can be an hour shorter or longer.
  const startOf = (days: number) => (days <= 0 ? startOfTodayIso(timezone, now) : startOfTodayIso(timezone, new Date(today - days * DAY_MS + DAY_MS / 2)));
  const tomorrow = startOfTodayIso(timezone, new Date(today + 1.5 * DAY_MS));
  return { start: startOf(back), end: back <= 0 ? tomorrow : startOf(back - 1) };
}

type Row = Pick<QueueRow, "source" | "direction" | "status" | "found_at" | "claimed_at" | "read_at" | "random_pick" | "tries">;

const none = (): DayCounts => ({ found: 0, opened: 0, good: 0, maybe: 0, no: 0, closed: 0, failed: 0 });

/** A visit's result for this job. One that couldn't be read waits for its next try. */
function resultOf({ status, tries }: Row): Exclude<keyof DayCounts, "found" | "opened"> | null {
  if (status === "good" || status === "maybe" || status === "no" || status === "closed" || status === "failed") return status;
  return status === "waiting" && tries > 0 ? "failed" : null;
}

async function problemsOf(supabase: SupabaseClient, start: string, end: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("automation_runs")
    .select("status, error_message, metrics")
    .in("workflow_id", ["visit", "first_run"])
    .gte("started_at", start)
    .lt("started_at", end)
    .order("started_at", { ascending: true });
  if (error) throw new Error(`Couldn't read the run history: ${error.message}`);
  const all = (data as { status: string; error_message: string | null; metrics: { visit?: { problems?: string[] } } | null }[]).flatMap((run) => [
    ...(run.metrics?.visit?.problems ?? []),
    ...(run.status === "failed" ? [friendlyRunError(run.error_message)] : []),
  ]);
  return [...new Set(all)];
}

export async function getDayReport(
  supabase: SupabaseClient,
  { back, timezone, kinds, now = new Date() }: { back: number; timezone: string | null; kinds: { id: string; name: string }[]; now?: Date }
): Promise<DayReport> {
  const { start, end } = dayBounds(timezone, back, now);
  const [rows, problems] = await Promise.all([
    readAll<Row>(
      (from, to) =>
        supabase
          .from("job_queue")
          .select("source, direction, status, found_at, claimed_at, read_at, random_pick, tries")
          .or(`and(found_at.gte.${start},found_at.lt.${end}),and(claimed_at.gte.${start},claimed_at.lt.${end})`)
          .order("id")
          .range(from, to),
      "read the day's jobs"
    ),
    problemsOf(supabase, start, end),
  ]);
  const within = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(start) && Date.parse(at) < Date.parse(end);

  const counts = none();
  const sites = new Map<PlanSourceId, DayCounts>();
  const byKind = new Map<string | null, DayCounts>();
  const test = { read: 0, good: 0 };
  const names = new Map(kinds.map((kind) => [kind.id, kind.name]));
  const entry = <K>(map: Map<K, DayCounts>, key: K) => map.get(key) ?? map.set(key, none()).get(key)!;

  for (const row of rows) {
    const add = (key: keyof DayCounts) => {
      counts[key]++;
      entry(sites, siteOf(row.source))[key]++;
      // Company pages aren't searched by word, and a kind may be gone from the plan.
      entry(byKind, row.direction && names.has(row.direction) ? row.direction : null)[key]++;
    };
    if (within(row.found_at)) add("found");
    if (within(row.read_at)) add("opened");
    const result = within(row.claimed_at) ? resultOf(row) : null;
    if (!result) continue;
    add(result);
    if (row.random_pick) {
      test.read++;
      if (result === "good") test.good++;
    }
  }

  return {
    day: localDay(timezone, new Date(start)),
    counts,
    sites: [...sites].map(([id, c]) => ({ id, label: FIRST_RUN_SITE_LABELS[id], counts: c })),
    kinds: [...byKind].map(([id, c]) => ({ id, name: (id && names.get(id)) || "Other jobs", counts: c })).sort((a, b) => Number(a.id === null) - Number(b.id === null)),
    test,
    problems,
  };
}

function leftOutNote({ status, reason }: Pick<QueueRow, "status" | "reason">): string {
  if (status === "closed") return "Closed already";
  return reason ?? (status === "failed" ? "It couldn't be read" : "Not close enough to what you want");
}

function waitingNote(row: Pick<QueueRow, "status" | "title_score" | "place_fit">): string {
  if (inWrongPlace(row)) return "Not in a place you can work";
  if (row.status === "not_opened") return "Others looked better for two weeks";
  if (row.title_score === null) return "Not sorted yet";
  return row.title_score >= STRONG_TITLE ? "Looks promising" : row.title_score >= PROMISING_TITLE ? "Could fit" : "The title doesn't fit well";
}

/** Jobs that didn't make it, or that wait, best first. */
export async function getReportList(
  supabase: SupabaseClient,
  { list, back, offset, timezone, now = new Date() }: { list: ReportList; back: number; offset: number; timezone: string | null; now?: Date }
): Promise<{ rows: ReportRow[]; total: number }> {
  const { start, end } = dayBounds(timezone, back, now);
  const leftOut = list === "left_out";
  const at = leftOut ? "claimed_at" : "found_at";
  const { data, error, count } = await supabase
    .from("job_queue")
    .select("id, listing_id, title, company, location, url, status, score, reason, title_score, place_fit", { count: "exact" })
    .in("status", leftOut ? ["no", "closed", "failed"] : ["waiting", "not_opened"])
    .gte(at, start)
    .lt(at, end)
    .order(leftOut ? "score" : "title_score", { ascending: false, nullsFirst: false })
    .order("id")
    .range(offset, offset + LIST_SIZE - 1);
  if (error) throw new Error(`Couldn't list these jobs: ${error.message}`);
  const rows = (data ?? []) as unknown as QueueRow[];

  const saved = rows.length
    ? await supabase.from("jobs").select("job_id").in("job_id", rows.map((r) => r.listing_id)).eq("job_state", "new").eq("is_active", true)
    : { data: [], error: null };
  if (saved.error) throw new Error(`Couldn't read your list: ${saved.error.message}`);
  const onList = new Set((saved.data ?? []).map((job) => job.job_id as string));

  return {
    total: count ?? rows.length,
    rows: rows.map((row) => ({
      id: row.id,
      listingId: row.listing_id,
      title: row.title,
      company: row.company,
      location: row.location,
      url: row.url,
      score: leftOut ? row.score : null,
      note: leftOut ? leftOutNote(row) : waitingNote(row),
      onList: onList.has(row.listing_id),
    })),
  };
}
