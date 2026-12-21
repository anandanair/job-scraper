import type { KnownCandidate, TriagedCandidate } from "@/lib/scraper/types";
import type { SightingRecorder } from "./recorder";

/**
 * Helpers for the funnels that share the hybrid triage (LinkedIn, CareersFuture): turn the
 * triage result and the detail-fetch outcome into sightings, one per search that found a listing.
 */

type UrlFor = (listingId: string) => string | null;

const queriesOf = (c: { matchedQueries?: string[] }) => (c.matchedQueries?.length ? c.matchedQueries : [""]);

/** Known jobs (credit per search) and every candidate the triage rejected. */
export function recordTriage(
  recorder: SightingRecorder | undefined,
  source: string,
  triage: { known: KnownCandidate[]; allTriaged: TriagedCandidate[]; rememberedSkipIds?: string[] },
  urlFor: UrlFor
): void {
  if (!recorder) return;
  for (const id of triage.rememberedSkipIds ?? []) recorder.remembered(source, id);
  for (const k of triage.known) {
    recorder.known(
      { listingId: k.job_id, source, query: k.query, title: k.job_title, company: k.company, location: k.location, url: urlFor(k.job_id) },
      k.matchedJobId
    );
  }
  for (const c of triage.allTriaged) {
    if (c.passed) continue;
    for (const query of queriesOf(c)) {
      recorder.skip(
        {
          listingId: c.job_id,
          source,
          query,
          title: c.job_title,
          company: c.company,
          location: c.location,
          url: urlFor(c.job_id),
          triageScore: c.finalScore,
        },
        c.reasonCode ?? "other",
        c.reason
      );
    }
  }
}

/**
 * What happened to each candidate that passed triage: saved (details read), read_failed (tried,
 * no usable page), or, when the loop ended before reaching it, source_stopped (the site stopped
 * us) or daily_cap (today's limit was reached).
 */
export function recordWinners(
  recorder: SightingRecorder | undefined,
  source: string,
  winners: TriagedCandidate[],
  outcome: { saved: Set<string>; failed: Set<string>; stopped: boolean },
  urlFor: UrlFor
): void {
  if (!recorder) return;
  for (const c of winners) {
    for (const query of queriesOf(c)) {
      const input = {
        listingId: c.job_id,
        source,
        query,
        title: c.job_title,
        company: c.company,
        location: c.location,
        url: urlFor(c.job_id),
        triageScore: c.finalScore,
      };
      if (outcome.saved.has(c.job_id)) recorder.saved(input);
      else if (outcome.failed.has(c.job_id)) recorder.skip(input, "read_failed");
      else recorder.skip(input, outcome.stopped ? "source_stopped" : "daily_cap");
    }
  }
}

export const linkedInJobUrl = (id: string) => `https://www.linkedin.com/jobs/view/${id}`;
export const careersFutureJobUrl = (id: string) => `https://www.mycareersfuture.gov.sg/job/${id}`;
