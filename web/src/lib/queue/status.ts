import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import { decidePlan } from "@/lib/plan/gate";
import { getPlanState, type PlanState } from "@/lib/plan/store";
import type { PlanSourceId } from "@/lib/plan/types";
import { getCooldown } from "@/lib/scraper/cooldowns";
import { loadSorter, SorterError, type SorterSettings } from "@/lib/sorter";
import { STRONG_TITLE, WRONG_PLACE } from "./next";
import { SITE_SOURCES } from "./sites";
import { getSorterPause } from "./sorter-pause";
import type { NextCheck, QueueProblem, QueueStatusInfo } from "./status-text";

/** What waits, what today brought, and what happens next. */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type StatusSettings = SorterSettings & { automation_mode?: string | null; schedule_timezone?: string | null; last_scraped_at?: string | null };

const enabledSites = (state: PlanState): PlanSourceId[] | null =>
  state.status === "active" ? state.active.plan.sources.filter((s) => s.enabled).map((s) => s.id) : null;

function nextCheck({ automation_mode, last_scraped_at }: StatusSettings): NextCheck {
  if (automation_mode === "github") return { kind: "github" };
  if (automation_mode !== "local") return { kind: "manual" };
  return { kind: "hourly", at: last_scraped_at ? new Date(Date.parse(last_scraped_at) + HOUR_MS).toISOString() : null };
}

/** What the sorter said when it stopped in the last visit. A new visit always replaces it. */
async function lastSorterProblem(supabase: SupabaseClient, now: Date): Promise<string | null> {
  const { data } = await supabase
    .from("automation_runs")
    .select("metrics")
    .in("workflow_id", ["visit", "first_run"])
    .not("status", "in", "(running,skipped)")
    .gte("started_at", new Date(now.getTime() - DAY_MS).toISOString())
    .order("started_at", { ascending: false })
    .limit(1);
  return (data?.[0]?.metrics as { visit?: { sorterProblem?: string | null } } | null)?.visit?.sorterProblem ?? null;
}

async function findProblem(supabase: SupabaseClient, settings: StatusSettings, state: PlanState, now: Date): Promise<QueueProblem | null> {
  if (state.status !== "error" && decidePlan(state, false) === "paused") {
    return { kind: "plan", text: "waiting for you to approve your search plan", href: "/plan" };
  }
  const toAiSettings = "/settings?tab=ai";
  try {
    const sorter = loadSorter(settings);
    const [pause, problem] = await Promise.all([getSorterPause(supabase, sorter.id, now), lastSorterProblem(supabase, now)]);
    if (pause) return { kind: "limit", text: "your AI's daily limit is used up", until: pause.toISOString(), href: toAiSettings };
    if (problem) return { kind: "sorter", text: "your AI couldn't sort jobs last time", href: toAiSettings };
  } catch (err) {
    if (!(err instanceof SorterError)) throw err;
    return { kind: "sorter", text: "jobs can't be sorted without a working AI key", href: toAiSettings };
  }
  // GitHub has its own pause, for its own network.
  if (settings.automation_mode !== "github" && enabledSites(state)?.includes("linkedin")) {
    const paused = await getCooldown(supabase, "linkedin", now.getTime());
    if (paused) return { kind: "linkedin", text: "LinkedIn asked us to slow down, so it rests", until: paused.until.toISOString() };
  }
  return null;
}

export async function getQueueStatus(
  supabase: SupabaseClient,
  { now = new Date(), sample = false }: { now?: Date; /** The demo never looks for jobs, so nothing can hold it up. */ sample?: boolean } = {}
): Promise<QueueStatusInfo> {
  const [{ data, error }, state] = await Promise.all([
    supabase.from("app_settings").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    getPlanState(supabase),
  ]);
  if (error) throw new Error(`Couldn't read your settings: ${error.message}`);
  const settings = (data ?? {}) as StatusSettings;
  const sources = (enabledSites(state) ?? (Object.keys(SITE_SOURCES) as PlanSourceId[])).flatMap((site) => SITE_SOURCES[site]);

  const count = () => supabase.from("job_queue").select("id", { count: "exact", head: true });
  const [waiting, good, problem] = await Promise.all([
    count().eq("status", "waiting").in("source", sources).gte("title_score", STRONG_TITLE).or(`place_fit.is.null,place_fit.gte.${WRONG_PLACE}`),
    count().eq("status", "good").gte("claimed_at", startOfTodayIso(settings.schedule_timezone, now)),
    sample ? null : findProblem(supabase, settings, state, now),
  ]);
  if (waiting.error || good.error) throw new Error(`Couldn't read the job queue: ${(waiting.error ?? good.error)!.message}`);
  return { waiting: waiting.count ?? 0, goodToday: good.count ?? 0, next: nextCheck(settings), problem };
}
