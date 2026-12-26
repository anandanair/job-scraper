import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchPlan } from "@/lib/plan/types";
import { personText, whereText, type Sorter, type SorterError } from "@/lib/sorter";
import type { Resume } from "@/types";
import { inWrongPlace, UNKNOWN_PLACE } from "./next";
import { SITE_SOURCES } from "./sites";
import { listWaiting, saveOrder } from "./store";
import type { WaitingJob } from "./types";

/** Titles sorted before the result is saved. */
const CHUNK = 400;

/** These sites are searched in the user's own place. The others list jobs from everywhere. */
const SEARCHED_BY_PLACE = new Set<WaitingJob["source"]>(["linkedin", "careers_future"]);

/** What sites write when they give no place. */
export const NO_PLACE = /^[\s.–—-]*(n[/.]?a|none|tbd|tba|unknown|not (specified|available|applicable))?[\s.–—-]*$/i;

/**
 * Asks the sorter about jobs that are new or were sorted under an older plan: first whether the
 * person can work there, then how promising the title is. Titles in a wrong place aren't asked about.
 */
export async function sortWaiting({
  supabase,
  sorter,
  resume,
  plan,
  planVersion,
  now,
}: {
  supabase: SupabaseClient;
  sorter: Sorter;
  resume: Partial<Resume> | null;
  plan: SearchPlan;
  planVersion: number;
  now?: Date;
}): Promise<{ sorted: number; wrongPlace: number; stopped: SorterError | null }> {
  const result = { sorted: 0, wrongPlace: 0, stopped: null as SorterError | null };
  const jobs = (await listWaiting(supabase, Object.values(SITE_SOURCES).flat(), now)).filter((job) => job.title_plan_version !== planVersion);
  if (jobs.length === 0) return result;

  // Hundreds of jobs share a few places, so each place is asked about once.
  const placeName = (job: WaitingJob) => (SEARCHED_BY_PLACE.has(job.source) || NO_PLACE.test(job.location ?? "") ? "" : job.location!.trim());
  const names = [...new Set(jobs.map(placeName).filter(Boolean))];
  const places = names.length ? await sorter.sortPlaces(whereText(resume, plan), names.map((place) => ({ id: place, place }))) : null;
  if (places?.stopped) return { ...result, stopped: places.stopped };
  const fit = (job: WaitingJob) => (SEARCHED_BY_PLACE.has(job.source) ? 1 : (places?.done.get(placeName(job)) ?? UNKNOWN_PLACE));

  const wrong = jobs.filter((job) => inWrongPlace({ place_fit: fit(job) }));
  await saveOrder(supabase, wrong.map((job) => ({ job, title: null, place: fit(job) })), planVersion);
  result.wrongPlace = wrong.length;

  const person = personText(resume, plan);
  const reachable = jobs.filter((job) => !inWrongPlace({ place_fit: fit(job) }));
  for (let i = 0; i < reachable.length; i += CHUNK) {
    const chunk = reachable.slice(i, i + CHUNK);
    const titles = await sorter.sortTitles(person, chunk.map(({ id, title, company }) => ({ id, title, company })));
    const answered = chunk.filter(({ id }) => titles.done.has(id) || titles.failed.has(id));
    await saveOrder(supabase, answered.map((job) => ({ job, title: titles.done.get(job.id) ?? null, place: fit(job) })), planVersion);
    result.sorted += answered.length;
    if (titles.stopped) return { ...result, stopped: titles.stopped };
  }
  return result;
}
