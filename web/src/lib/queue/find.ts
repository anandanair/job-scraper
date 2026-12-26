import type { SupabaseClient } from "@supabase/supabase-js";
import { markTermsRun } from "@/lib/plan/term-runs";
import { termDirections } from "@/lib/plan/to-profile";
import { enabledDirections, type SearchPlan } from "@/lib/plan/types";
import { listCompanyJobs } from "@/lib/scraper/ats-boards";
import { getCompanyName, searchCareersFuture } from "@/lib/scraper/careers-future";
import { fetchLinkedInJobIds, pauseBetweenSearches } from "@/lib/scraper/linkedin";
import type { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import { fetchRemoteOkList } from "@/lib/scraper/remote-feeds";
import { findDuplicateJobId, getExistingJobsCache } from "@/lib/scraper/supabase-utils";
import type { CareersFutureConfig, LinkedInConfig, ScrapedJob } from "@/lib/scraper/types";
import { careersFutureJobUrl, linkedInJobUrl } from "@/lib/sightings/funnel-record";
import type { SightingRecorder } from "@/lib/sightings/recorder";
import { certainNo } from "./certain-no";
import { addListings } from "./store";
import type { Listing, QueueSource } from "./types";

/**
 * The search half of each site: puts every job it shows in the queue. Nothing is judged here
 * except the certain no's. Each page is stored as soon as it arrives, so a stopped search keeps
 * what it found, and its search word comes up again.
 */

/** LinkedIn shows 10 jobs a page: 0, 10 and 20. */
const LINKEDIN_LAST_START = 20;
const CAREERS_FUTURE_PAGES = 2;
const CAREERS_FUTURE_PAUSE_MS = 2_500;
/** RemoteOK lists read besides the newest jobs. */
const REMOTE_OK_TAGS = 8;
/** Listings per database call. */
const CHUNK = 200;

export interface FindContext {
  supabase: SupabaseClient;
  plan: SearchPlan;
  /** Notes jobs that are saved already and certain no's, for the run report. */
  recorder?: SightingRecorder;
}

export interface FindResult {
  /** Listings the site showed, repeats between searches included. */
  shown: number;
  added: number;
  inQueue: number;
  repeats: number;
  alreadySaved: number;
  certainNo: number;
  /** Search words, tags or companies that were read to the end. */
  finished: string[];
  /** The ones that weren't. They come up again. */
  unfinished: string[];
}

const emptyResult = (): FindResult => ({
  shown: 0,
  added: 0,
  inQueue: 0,
  repeats: 0,
  alreadySaved: 0,
  certainNo: 0,
  finished: [],
  unfinished: [],
});

/** Stores one page. Says whether anything on it was new. */
async function storePage({ supabase, plan, recorder }: FindContext, source: QueueSource, page: Listing[], result: FindResult): Promise<boolean> {
  const saved = await getExistingJobsCache(supabase);
  const wanted = new Map<string, Listing>();
  result.shown += page.length;
  for (const listing of page) {
    const { listingId, title, company, location, url } = listing;
    const sighting = { listingId, source, query: listing.searchWord, title, company, location, url };
    const savedId = findDuplicateJobId(listingId, company, title, saved);
    if (savedId) {
      result.alreadySaved++;
      recorder?.known(sighting, savedId);
      continue;
    }
    const no = certainNo(plan, listing);
    if (no) {
      result.certainNo++;
      recorder?.skip(sighting, no.reason, no.detail);
      continue;
    }
    wanted.set(listingId, listing);
  }

  const listings = [...wanted.values()];
  let added = 0;
  for (let i = 0; i < listings.length; i += CHUNK) {
    const stored = await addListings(supabase, source, listings.slice(i, i + CHUNK));
    added += stored.added.length;
    result.inQueue += stored.seen.length;
    result.repeats += stored.repeats.length;
  }
  result.added += added;
  return added > 0;
}

/** Up to 3 pages per search word. Run it inside withLinkedInPause, which provides the guard. */
export async function findLinkedIn(
  ctx: FindContext,
  words: string[],
  { config, lookbacks, guard }: { config: LinkedInConfig; lookbacks: Record<string, string>; guard: LinkedInRunGuard }
): Promise<FindResult> {
  const result = emptyResult();
  const directions = termDirections(ctx.plan);
  for (const [i, word] of words.entries()) {
    // After a "slow down" the other words wait for the next visit.
    if (guard.stopped || guard.slowed) {
      result.unfinished.push(word);
      continue;
    }
    if (i > 0) await pauseBetweenSearches(guard, config);
    let failed = false;
    await fetchLinkedInJobIds(
      word,
      config.location,
      { ...config, jobPostingDate: lookbacks[word.toLowerCase()] ?? config.jobPostingDate },
      {
        guard,
        adaptiveMaxStart: LINKEDIN_LAST_START,
        onFailed: () => (failed = true),
        onPage: (jobs) =>
          storePage(
            ctx,
            "linkedin",
            jobs.flatMap((job) =>
              job.job_title
                ? [
                    {
                      listingId: job.job_id,
                      title: job.job_title,
                      company: job.company ?? null,
                      location: job.location ?? null,
                      url: linkedInJobUrl(job.job_id),
                      postedAt: job.posted_at ?? null,
                      searchWord: word,
                      direction: directions.get(word.toLowerCase()) ?? null,
                    },
                  ]
                : []
            ),
            result
          ),
      }
    );
    await finishWord(ctx, "linkedin", word, !failed && !guard.stopped, result);
  }
  return result;
}

/** The newest 200 jobs per search word at most. */
export async function findCareersFuture(ctx: FindContext, words: string[], config: CareersFutureConfig): Promise<FindResult> {
  const result = emptyResult();
  const directions = termDirections(ctx.plan);
  for (const [i, word] of words.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, CAREERS_FUTURE_PAUSE_MS));
    const ok = await searchCareersFuture(
      word,
      config,
      (items) =>
        storePage(
          ctx,
          "careers_future",
          items.flatMap((item) => {
            const id = item.uuid?.trim();
            const title = item.title?.trim();
            if (!id || !title) return [];
            const day = item.metadata?.newPostingDate;
            return [
              {
                listingId: id,
                title,
                company: getCompanyName(item),
                location: "Singapore",
                url: careersFutureJobUrl(id),
                postedAt: day && !Number.isNaN(Date.parse(day)) ? new Date(day).toISOString() : null,
                searchWord: word,
                direction: directions.get(word.toLowerCase()) ?? null,
              },
            ];
          }),
          result
        ),
      CAREERS_FUTURE_PAGES
    );
    await finishWord(ctx, "careers_future", word, ok, result);
  }
  return result;
}

async function finishWord(ctx: FindContext, source: QueueSource | "ats", word: string, ok: boolean, result: FindResult): Promise<void> {
  (ok ? result.finished : result.unfinished).push(word);
  if (ok) await markTermsRun(ctx.supabase, source, [word]);
}

/** RemoteOK's list of the newest jobs of all kinds. */
const NEWEST = "newest";

/** The RemoteOK lists to read, with the kind of work each belongs to. */
export function remoteOkLists(plan: SearchPlan): Map<string, string | null> {
  // Turns between kinds of work, so the limit doesn't leave the last ones out.
  const lists = new Map<string, string | null>([[NEWEST, null]]);
  const directions = enabledDirections(plan);
  const longest = Math.max(0, ...directions.map((d) => d.remoteTags.length));
  for (let i = 0; i < longest; i++) {
    for (const d of directions) {
      const tag = d.remoteTags[i];
      if (tag && !lists.has(tag) && lists.size <= REMOTE_OK_TAGS) lists.set(tag, d.id);
    }
  }
  return lists;
}

/** Jobs from these RemoteOK lists (names from remoteOkLists). RemoteOK sends the text along. */
export async function findRemoteOk(ctx: FindContext, names: string[]): Promise<FindResult> {
  const result = emptyResult();
  const lists = remoteOkLists(ctx.plan);

  const store = (jobs: ScrapedJob[], name: string) =>
    storePage(
      ctx,
      "remote_ok",
      jobs.map((job) => ({
        listingId: job.job_id,
        title: job.job_title!,
        company: job.company,
        location: job.location,
        url: job.application_url ?? null,
        postedAt: job.posted_at ?? null,
        searchWord: name === NEWEST ? null : name,
        direction: lists.get(name) ?? null,
        post: job,
      })),
      result
    );

  for (const name of names) {
    const jobs = await fetchRemoteOkList(name === NEWEST ? null : name);
    if (jobs) await store(jobs, name);
    await finishWord(ctx, "remote_ok", name, jobs !== null, result);
  }
  return result;
}

/** Every job on these companies' pages, without the text. */
export async function findCompanyPages(ctx: FindContext, companies: string[]): Promise<FindResult> {
  const result = emptyResult();
  for (const company of companies) {
    const page = await listCompanyJobs(company);
    if (page) {
      await storePage(
        ctx,
        page.site,
        page.jobs.map((job) => ({
          listingId: job.job_id,
          title: job.title,
          company: job.company,
          location: job.location,
          url: job.url,
          postedAt: job.posted_at,
          searchWord: null,
          direction: null,
        })),
        result
      );
    }
    await finishWord(ctx, "ats", company, page !== null, result);
  }
  return result;
}
