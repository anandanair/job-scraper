import * as cheerio from "cheerio";
import {
  ScrapedJob,
  CandidateJob,
  LinkedInConfig,
  LinkedInFunnelMetrics,
  LinkedInFunnelResult,
  LinkedInBlockInfo,
  FunnelHooks,
} from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";
import { SupabaseClient } from "@supabase/supabase-js";
import { getExistingJobsCache } from "./supabase-utils";
import { resolveGeoLocation } from "../setup/geoLocations";
import { triageLinkedInCandidates } from "./linkedin-triage";
import type { QueryCandidateBatch } from "./title-relevance";
import type { DreamJobProfile, Resume } from "@/types";
import type { SearchPlan } from "../plan/types";
import { ImpersonationUnavailableError, IMPIT_FIX_HINT } from "../impit-client";
import {
  LinkedInRunGuard,
  acceptLanguageFor,
  blockReasonFor,
  describeLinkedInBlock,
  guardedLinkedInFetch,
} from "./linkedin-transport";
import { currentEnvironment, getCooldown, recordBlock, recordClean } from "./cooldowns";
import { linkedInJobUrl, recordTriage, recordWinners } from "../sightings/funnel-record";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

/** Normal pause, or a slower one once LinkedIn has asked us to slow down this run. */
function paceSeconds(guard: LinkedInRunGuard, normal: [number, number], slowed: [number, number]): number {
  const [min, max] = guard.slowed ? slowed : normal;
  return randomBetween(min, max);
}

function timeoutMs(config?: LinkedInConfig): number {
  return Math.max(5, config?.requestTimeoutSeconds ?? 30) * 1000;
}

/** The card's `<time datetime="2026-12-20">` as an ISO timestamp, or null. */
export function parseCardPostedAt(datetime: string | undefined | null): string | null {
  if (!datetime || !/^\d{4}-\d{2}-\d{2}/.test(datetime.trim())) return null;
  const at = Date.parse(datetime.trim());
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

export interface FetchLinkedInPhase1Options {
  existingIds?: Set<string>;
  companyTitleKeys?: Set<string>;
  targetBuffer?: number;
  adaptiveMaxStart?: number;
  /** Circuit breaker shared across the run; once it trips no more requests are sent. */
  guard?: LinkedInRunGuard;
  /** Called when the search ended early because a request failed. */
  onFailed?: () => void;
}

/** Search pages a whole run may read at worst: five searches of six pages (ten cards a page). */
const MAX_SEARCH_PAGES_PER_RUN = 30;

/**
 * How deep each search may page. More searches page less deep, so a run's total number of
 * requests stays about the same and LinkedIn isn't given a reason to block us.
 */
export function maxStartFor(searches: number, configured: number): number {
  if (searches <= 5) return Math.max(configured, 50);
  const pages = Math.max(1, Math.floor(MAX_SEARCH_PAGES_PER_RUN / searches));
  return pages * 10 - 5; // pages start at 0, 10, 20...
}

/**
 * 1. Fetch job card candidates (ID, title, company, location, posted date) from LinkedIn guest search API.
 * Supports adaptive pagination: stops early once enough unseen candidates are found, or paginates deeper (up to adaptiveMaxStart) when yield is low.
 * Rate limits are waited out by the guard; a hard block, sign-in wall or spent waiting budget stops it.
 */
export async function fetchLinkedInJobIds(
  searchQuery: string,
  location: string,
  config: LinkedInConfig,
  adaptiveOptions?: FetchLinkedInPhase1Options
): Promise<CandidateJob[]> {
  const candidateJobs: CandidateJob[] = [];
  const seenIds = new Set<string>();
  let start = 0;
  const maxStart = adaptiveOptions?.adaptiveMaxStart ?? config.maxStart;
  const targetBuffer = adaptiveOptions?.targetBuffer;
  const existingIds = adaptiveOptions?.existingIds;
  const companyTitleKeys = adaptiveOptions?.companyTitleKeys;
  const guard = adaptiveOptions?.guard ?? new LinkedInRunGuard();
  let unseenFound = 0;

  // Resolve canonical location and prevent stale/mismatched Singapore Geo ID
  const resolved = resolveGeoLocation(location, config.geoId);
  const effectiveLocation = resolved.name || location;
  const effectiveGeoId = resolved.geoId || (String(config.geoId) !== "102454443" ? config.geoId : "");
  const geoIdParam = effectiveGeoId ? `&geoId=${encodeURIComponent(String(effectiveGeoId))}` : "";

  const fWtParam = config.f_WT ? `&f_WT=${encodeURIComponent(config.f_WT)}` : "";
  const jobTypeParam = config.jobType ? `&f_JT=${encodeURIComponent(config.jobType)}` : "";
  const sortByParam = `&sortBy=${config.sortBy === "recent" ? "DD" : "R"}`;
  const fetchOptions = { timeoutMs: timeoutMs(config), acceptLanguage: acceptLanguageFor(location, config.geoId) };

  console.log(
    `[LinkedIn] --- Phase 1: Scraping Candidate IDs for "${searchQuery}" (Location: "${effectiveLocation}", GeoID: ${effectiveGeoId || "none"}, Sort: ${config.sortBy === "recent" ? "Recent" : "Relevance"}, Max Start: ${maxStart}) ---`
  );

  while (start <= maxStart && !guard.stopped) {
    const targetUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(
      searchQuery
    )}&location=${encodeURIComponent(effectiveLocation)}${geoIdParam}&f_TPR=${config.jobPostingDate}${jobTypeParam}${fWtParam}${sortByParam}&start=${start}`;

    if (start > 0) {
      const sleepTime = paceSeconds(guard, [8.0, 16.0], [15.0, 25.0]);
      console.log(`[LinkedIn] Waiting for ${sleepTime.toFixed(2)}s before next search page...`);
      await sleep(sleepTime * 1000);
    }

    console.log(`[LinkedIn] Scraping URL: ${targetUrl}`);
    const { result, action } = await guardedLinkedInFetch(targetUrl, "search", guard, fetchOptions);

    if (action !== "continue" || !result) {
      if (result?.state === "error") {
        console.log(`[LinkedIn] Request failed at start=${start} (${result.error || `HTTP ${result.status}`}). Stopping this search.`);
        adaptiveOptions?.onFailed?.();
      }
      break;
    }
    if (result.state === "end_of_results") {
      console.log(`[LinkedIn] Received empty response at start=${start}. Stopping pagination.`);
      break;
    }

    const $ = cheerio.load(result.html);
    const jobElements = $("li").toArray();

    if (jobElements.length === 0) {
      console.log(`[LinkedIn] No job listings ('li' elements) found on page at start=${start}. Stopping.`);
      break;
    }

    console.log(`[LinkedIn] Found ${jobElements.length} potential job elements on this page.`);
    let jobsFoundThisIteration = 0;

    for (const el of jobElements) {
      const $el = $(el);
      const jobUrn = $el.find("[data-entity-urn]").first().attr("data-entity-urn");
      const match = jobUrn?.match(/urn:li:jobPosting:(\d+)/);
      const jobId = match?.[1];

      if (jobId && !seenIds.has(jobId)) {
        const title = $el.find("h3.base-search-card__title").text().replace(/\s+/g, " ").trim() || null;
        const company = $el.find("h4.base-search-card__subtitle").text().replace(/\s+/g, " ").trim() || null;
        const loc = $el.find("span.job-search-card__location").text().replace(/\s+/g, " ").trim() || null;
        const postedAt = parseCardPostedAt($el.find("time[datetime]").first().attr("datetime"));

        seenIds.add(jobId);
        candidateJobs.push({
          job_id: jobId,
          job_title: title,
          company,
          location: loc,
          posted_at: postedAt,
        });
        jobsFoundThisIteration++;

        const isKnownId = existingIds?.has(jobId) ?? false;
        const comboKey = company && title ? `${company.toLowerCase()}:::${title.toLowerCase()}` : null;
        const isKnownCombo = comboKey ? (companyTitleKeys?.has(comboKey) ?? false) : false;
        if (!isKnownId && !isKnownCombo) {
          unseenFound++;
        }
      }
    }

    console.log(`[LinkedIn] Added ${jobsFoundThisIteration} unique job IDs from this page.`);
    if (jobsFoundThisIteration === 0 && jobElements.length > 0) {
      console.log("[LinkedIn] Found elements but no new job IDs extracted. End of relevant results.");
      break;
    }

    if (typeof targetBuffer === "number" && unseenFound >= targetBuffer) {
      console.log(
        `[LinkedIn] Adaptive buffer met (${unseenFound}/${targetBuffer} unseen candidates) at start=${start}. Stopping pagination early.`
      );
      break;
    }

    start += Math.max(jobElements.length, 10);
  }

  console.log(`[LinkedIn] --- Finished Phase 1: Found ${candidateJobs.length} candidate jobs ---`);
  return candidateJobs;
}

/**
 * 2. Fetch detailed information for a single LinkedIn job posting ID.
 * Returns null when the page can't be used; check `guard.stopped` to tell a block from a bad page.
 * Throws ImpersonationUnavailableError when impit can't load.
 * Without a guard it never waits on a rate limit (the job importer must answer quickly);
 * the funnel passes its patient guard.
 */
export async function fetchLinkedInJobDetails(
  jobId: string,
  candidateFallback?: CandidateJob,
  config?: LinkedInConfig,
  guard: LinkedInRunGuard = new LinkedInRunGuard({ waitBudgetMs: 0 })
): Promise<ScrapedJob | null> {
  if (guard.stopped) return null;
  const minDelay = config?.detailFetchMinDelay ?? 12.0;
  const maxDelay = config?.detailFetchMaxDelay ?? 22.0;

  const sleepTime = paceSeconds(guard, [minDelay, maxDelay], [Math.max(minDelay, 20.0), Math.max(maxDelay, 35.0)]);
  console.log(`[LinkedIn] Waiting ${sleepTime.toFixed(2)}s before fetching details for job ID: ${jobId}...`);
  await sleep(sleepTime * 1000);

  const detailUrl = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId}`;
  const { result, action } = await guardedLinkedInFetch(detailUrl, "detail", guard, {
    timeoutMs: timeoutMs(config),
    acceptLanguage: acceptLanguageFor(config?.location, config?.geoId),
  });

  if (action !== "continue" || !result) {
    if (result?.state === "error") {
      console.log(`[LinkedIn] Could not fetch details for job ID ${jobId} (${result.error || `HTTP ${result.status}`}).`);
    }
    return null;
  }
  if (result.state === "not_found") {
    console.log(`[LinkedIn] Job ID ${jobId} is no longer on LinkedIn (HTTP ${result.status}).`);
    return null;
  }

  const responseText = result.html;
  const postedAt = candidateFallback?.posted_at || new Date().toISOString();

  try {
    const $ = cheerio.load(responseText);

    // Extract Company
    let company: string | null = null;
    const companyImgAlt = $("div.top-card-layout__card a img").attr("alt");
    if (companyImgAlt && companyImgAlt.trim()) {
      company = companyImgAlt.trim();
    }
    if (!company) {
      const companyLink = $("a.topcard__org-name-link").text().trim();
      if (companyLink) company = companyLink;
    }
    if (!company) {
      const subTitleSpan = $("span.topcard__flavor").text().trim();
      if (subTitleSpan) company = subTitleSpan;
    }
    if (!company && candidateFallback?.company) {
      company = candidateFallback.company;
    }

    // Extract Job Title
    let jobTitle: string | null = null;
    const titleH1 = $("h1.top-card-layout__title, h2.topcard__title").text().trim();
    if (titleH1) {
      jobTitle = titleH1;
    }
    if (!jobTitle) {
      const rawTitle = $("div.top-card-layout__entity-info a").first().text().trim();
      if (rawTitle) {
        jobTitle = rawTitle.split(/\r?\n/)[0].trim();
      }
    }
    if (!jobTitle && candidateFallback?.job_title) {
      jobTitle = candidateFallback.job_title;
    }
    if (jobTitle && jobTitle.includes("\n")) {
      jobTitle = jobTitle.split(/\r?\n/)[0].trim() || candidateFallback?.job_title || jobTitle;
    }

    // Extract Seniority Level
    let level: string | null = null;
    $("ul.description__job-criteria-list li").each((_, li) => {
      const header = $(li).find("h3.description__job-criteria-subheader").text();
      if (header && header.includes("Seniority level")) {
        const levelText = $(li).find("span.description__job-criteria-text").text().trim();
        if (levelText) {
          level = levelText;
          return false; // Break
        }
      }
    });

    // Extract Location
    let location: string | null = null;
    const locSpan = $("span.topcard__flavor.topcard__flavor--bullet").text().trim();
    if (locSpan) location = locSpan;
    if (!location) {
      const locFallback = $("div.topcard__flavor-row span.topcard__flavor").text().trim();
      if (locFallback) location = locFallback;
    }
    if (!location && candidateFallback?.location) {
      location = candidateFallback.location;
    }

    // Extract Description
    const descDiv = $("div.show-more-less-html__markup");
    const descriptionHtml = descDiv.length > 0 ? descDiv.html() || "" : "";
    const markdown = convertHtmlToMarkdown(descriptionHtml);

    if (!markdown || !markdown.trim()) {
      console.warn(`[LinkedIn] Skipping job ID ${jobId} due to empty description after conversion.`);
      return null;
    }

    // Extract Workplace Type & Salary
    let workplaceType: "remote" | "hybrid" | "onsite" | null = null;
    const combinedText = `${jobTitle || ""} ${location || ""} ${markdown.slice(0, 1500)}`.toLowerCase();
    if (combinedText.includes("remote")) {
      workplaceType = "remote";
    } else if (combinedText.includes("hybrid")) {
      workplaceType = "hybrid";
    } else if (location) {
      workplaceType = "onsite";
    }

    let salaryMin: number | null = null;
    let salaryMax: number | null = null;
    let salaryCurrency: string | null = null;
    let salaryPeriod: string | null = null;

    // Try extracting compensation from top-card text or criteria
    const compensationText = $("div.salary, span.compensation__salary, div.topcard__flavor-row").text();
    const searchSalaryText = compensationText + " " + markdown.slice(0, 1000);
    const salaryMatch = searchSalaryText.match(/([$€£]|SGD|USD|EUR|INR)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*(?:-|to)\s*([$€£]|SGD|USD|EUR|INR)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*(?:\/|\s+per\s+)?(yr|year|annum|mo|month|hr|hour)?/i);

    if (salaryMatch) {
      const rawCurr = salaryMatch[1];
      salaryCurrency = rawCurr === "$" ? "USD" : rawCurr === "€" ? "EUR" : rawCurr === "£" ? "GBP" : rawCurr.toUpperCase();
      salaryMin = parseFloat(salaryMatch[2].replace(/,/g, ""));
      salaryMax = parseFloat(salaryMatch[4].replace(/,/g, ""));
      const rawPeriod = (salaryMatch[5] || "").toLowerCase();
      salaryPeriod = rawPeriod.startsWith("yr") || rawPeriod.startsWith("annum") || rawPeriod.startsWith("year")
        ? "year"
        : rawPeriod.startsWith("hr") || rawPeriod.startsWith("hour")
          ? "hour"
          : "month";
    }

    return {
      job_id: jobId,
      company,
      job_title: jobTitle,
      level,
      location,
      provider: "linkedin",
      description: markdown,
      posted_at: postedAt,
      salary_min: salaryMin,
      salary_max: salaryMax,
      salary_currency: salaryCurrency,
      salary_period: salaryPeriod,
      workplace_type: workplaceType,
      application_url: `https://www.linkedin.com/jobs/view/${jobId}`,
    };
  } catch (err) {
    console.error(`[LinkedIn] Error parsing details for job ID ${jobId}:`, err);
    return null;
  }
}

export interface LinkedInGlobalFunnelOptions {
  queries: string[];
  /** The whole plan: titles are judged against all of it, not only this run's searches. */
  plan?: SearchPlan | null;
  /** Posted-within filter per search (lowercase); others use the config's. */
  lookbacks?: Record<string, string>;
  location: string;
  supabase: SupabaseClient | null | undefined;
  config: LinkedInConfig;
  dailyCap: number;
  remainingQuota: number;
  baseResume?: Resume | null;
  dreamJobProfile?: DreamJobProfile | null;
  useLlmTriage?: boolean;
  hooks?: FunnelHooks;
}

/** GitHub runs log in UTC, so name the zone there; local runs use the computer's own time. */
function messageTimeZone(): string | undefined {
  return currentEnvironment() === "github" ? "UTC" : undefined;
}

/**
 * Smart Global LinkedIn Funnel:
 * 0. Skips LinkedIn entirely while an earlier rate limit / block pause is in force.
 * 1. Runs adaptive Phase 1 across ALL configured queries first.
 * 2. Merges, deduplicates, and triages the global pool (deterministic + optional 1-call LLM title triage).
 * 3. Applies a strict quality floor and fetches Phase 2 job details ONLY for top qualifying candidates.
 * Rate limits are waited out and the same request retried. A hard block, the sign-in wall, or
 * spending the whole waiting budget stops all LinkedIn requests for the run and pauses LinkedIn
 * across runs (scraper_cooldowns); whatever was collected before it is still used.
 */
export async function runLinkedInGlobalFunnel(
  options: LinkedInGlobalFunnelOptions
): Promise<LinkedInFunnelResult> {
  const {
    queries,
    location,
    supabase,
    config,
    dailyCap,
    remainingQuota,
    baseResume,
    dreamJobProfile,
    useLlmTriage = true,
    hooks,
    plan,
    lookbacks = {},
  } = options;
  /** Searches that ran to the end. */
  const searched = new Set<string>();

  const strictness = config.relevanceStrictness || "balanced";
  const sortBy = config.sortBy || "relevance";

  const emptyMetrics: LinkedInFunnelMetrics = {
    queries_executed: 0,
    strictness,
    sort_by: sortBy,
    discovered_raw: 0,
    unique_candidates: 0,
    skipped_already_in_db: 0,
    hard_rejected: 0,
    llm_triage_used: false,
    passed_quality_floor: 0,
    rejected_below_floor: 0,
    details_fetched: 0,
    jobs_saved: 0,
    daily_cap: dailyCap,
    remaining_quota: remainingQuota,
    per_query_yield: {},
    sample_rejections: [],
  };

  if (queries.length === 0 || remainingQuota <= 0) {
    return { jobs: [], metrics: emptyMetrics };
  }

  const announce = (blocked: LinkedInBlockInfo) => {
    hooks?.onProgress?.({ kind: "blocked", reason: blocked.reason, until: blocked.until, message: blocked.message });
    return blocked;
  };

  // 0. An earlier run hit a block: don't touch LinkedIn until the pause ends.
  const paused = await getCooldown(supabase, "linkedin");
  if (paused) {
    const reason = blockReasonFor(paused.state);
    const blocked = announce({
      reason,
      until: paused.until.toISOString(),
      message: describeLinkedInBlock(reason, paused.until, { pausedBefore: true, timeZone: messageTimeZone() }),
      pausedBefore: true,
    });
    console.log(`[LinkedIn] Skipping LinkedIn: paused until ${paused.until.toISOString()} after an earlier ${paused.state}.`);
    return { jobs: [], metrics: emptyMetrics, blocked };
  }

  // Patient: throttles are waited out (1, 2, 4 min, then 10-min breaks, up to 45 min a run).
  const guard = new LinkedInRunGuard({
    onCooldown: (seconds, attempt) => hooks?.onProgress?.({ kind: "cooling_down", seconds, attempt }),
  });
  const detailedNewJobs: ScrapedJob[] = [];
  let metrics: LinkedInFunnelMetrics = emptyMetrics;

  try {
    metrics = await runFunnelSteps();
  } catch (err) {
    if (!(err instanceof ImpersonationUnavailableError)) throw err;
    console.warn(`[LinkedIn] Skipping LinkedIn: browser impersonation (impit) could not load (${err.reason}). ${IMPIT_FIX_HINT}`);
    const blocked = announce({
      reason: "no_impersonation",
      until: null,
      message: describeLinkedInBlock("no_impersonation", null),
      pausedBefore: false,
    });
    return { jobs: detailedNewJobs, metrics, blocked };
  }

  if (guard.stopped) {
    const { state, status, retryAfterMs } = guard.stopped;
    const until = await recordBlock(supabase, "linkedin", state, status, retryAfterMs);
    const reason = blockReasonFor(state);
    const blocked = announce({
      reason,
      until: until.toISOString(),
      message: describeLinkedInBlock(reason, until, { timeZone: messageTimeZone() }),
      pausedBefore: false,
    });
    console.warn(`[LinkedIn] ${blocked.message}`);
    return { jobs: detailedNewJobs, metrics, blocked };
  }

  await recordClean(supabase, "linkedin");
  return { jobs: detailedNewJobs, metrics, searchedTerms: [...searched] };

  async function runFunnelSteps(): Promise<LinkedInFunnelMetrics> {
    const { existingIds, companyTitleKeys, companyTitleToJobId } = await getExistingJobsCache(supabase);
    const targetBuffer = Math.max(10, Math.ceil((remainingQuota * 2) / queries.length));
    const adaptiveMaxStart = maxStartFor(queries.length, config.maxStart);

    const batches: QueryCandidateBatch[] = [];
    const perQueryYield: Record<string, { raw: number; selected: number }> = {};
    let queriesExecuted = 0;

    for (let i = 0; i < queries.length && !guard.stopped; i++) {
      const query = queries[i];
      console.log(`\n------------------------------------------------------------`);
      console.log(`[LinkedIn] Phase 1 Query (${i + 1}/${queries.length}): "${query}" (Adaptive buffer: ${targetBuffer})`);
      console.log(`------------------------------------------------------------`);
      hooks?.onProgress?.({ kind: "searching", query, index: i, total: queries.length });

      let failed = false;
      const searchConfig = { ...config, jobPostingDate: lookbacks[query.toLowerCase()] ?? config.jobPostingDate };
      const candidates = await fetchLinkedInJobIds(query, location, searchConfig, {
        existingIds,
        companyTitleKeys,
        targetBuffer,
        adaptiveMaxStart,
        guard,
        onFailed: () => (failed = true),
      });
      queriesExecuted++;
      if (!failed && !guard.stopped) searched.add(query);

      batches.push({ query, queryIndex: i, candidates });
      perQueryYield[query] = { raw: candidates.length, selected: 0 };

      if (i < queries.length - 1 && !guard.stopped) {
        const cushion = guard.slowed ? 10 : 0;
        const queryDelay = randomBetween(config.searchQueryMinDelay + cushion, config.searchQueryMaxDelay + cushion);
        console.log(`[LinkedIn] Waiting ${queryDelay.toFixed(2)}s before next Phase 1 query...`);
        await sleep(queryDelay * 1000);
      }
    }

    const totalCandidates = batches.reduce((sum, b) => sum + b.candidates.length, 0);
    if (totalCandidates === 0) {
      return { ...emptyMetrics, queries_executed: queriesExecuted, per_query_yield: perQueryYield };
    }

    console.log(`\n[LinkedIn] --- Global Hybrid Triage (Strictness: ${strictness}) ---`);
    hooks?.onProgress?.({ kind: "triaging", candidates: totalCandidates });
    const recorder = hooks?.recorder;
    if (recorder && supabase) {
      await recorder.loadPriorFor(supabase, batches.flatMap((b) => b.candidates.map((c) => c.job_id)));
    }
    const triage = await triageLinkedInCandidates({
      isRememberedSkip: recorder ? (id) => recorder.isRememberedSkip("linkedin", id) : undefined,
      batches,
      queries,
      plan,
      existingIds,
      companyTitleKeys,
      companyTitleToJobId,
      baseResume,
      dreamJobProfile,
      strictness,
      useLlmTriage,
    });
    recordTriage(hooks?.recorder, "linkedin", triage, linkedInJobUrl);

    console.log(
      `[LinkedIn Funnel] Discovered: ${triage.discoveredRaw} raw cards -> ` +
        `${triage.skippedAlreadyInDb} already in DB -> ` +
        `${triage.uniqueCandidates} unique unseen -> ` +
        `${triage.hardRejected} hard-rejected -> ` +
        `${triage.passedQualityFloor} passed "${strictness}" quality floor ` +
        `(LLM triage: ${triage.llmTriageUsed ? "active" : "deterministic fallback"}).`
    );

    if (triage.sampleRejections.length > 0) {
      console.log("[LinkedIn Funnel] Sample filtered-out candidates:");
      for (const rej of triage.sampleRejections) {
        console.log(`  - [Score ${rej.score}] "${rej.job_title}" @ ${rej.company || "Unknown"} -> ${rej.reason}`);
      }
    }

    const baseMetrics: LinkedInFunnelMetrics = {
      ...emptyMetrics,
      queries_executed: queriesExecuted,
      discovered_raw: triage.discoveredRaw,
      unique_candidates: triage.uniqueCandidates,
      skipped_already_in_db: triage.skippedAlreadyInDb,
      hard_rejected: triage.hardRejected,
      llm_triage_used: triage.llmTriageUsed,
      passed_quality_floor: triage.passedQualityFloor,
      rejected_below_floor: triage.rejectedBelowFloor,
      per_query_yield: perQueryYield,
      sample_rejections: triage.sampleRejections,
    };

    if (triage.winners.length === 0) {
      console.log("[LinkedIn Funnel] No candidates cleared the strict quality floor. Skipping Phase 2.");
      return { ...baseMetrics, passed_quality_floor: 0 };
    }
    if (guard.stopped) {
      console.log("[LinkedIn Funnel] LinkedIn stopped during search, so job details can't be fetched this run.");
      recordWinners(hooks?.recorder, "linkedin", triage.winners, { saved: new Set(), failed: new Set(), stopped: true }, linkedInJobUrl);
      return baseMetrics;
    }

    const targetCount = Math.min(remainingQuota, triage.winners.length);
    if (targetCount < remainingQuota) {
      console.log(
        `[LinkedIn Funnel] Strict quality floor found ${triage.winners.length}/${remainingQuota} qualifying jobs (skipping ${triage.rejectedBelowFloor} lower-fit candidates).`
      );
    }

    console.log(`\n[LinkedIn] --- Phase 2: Fetching Job Details (Target: up to ${targetCount} of ${triage.winners.length} Qualifying Jobs) ---`);

    let attempted = 0;
    const failedIds = new Set<string>();
    const savedIds = new Set<string>();
    for (const candidate of triage.winners) {
      if (detailedNewJobs.length >= remainingQuota || guard.stopped) {
        break;
      }
      console.log(
        `[LinkedIn] Fetching [${candidate.job_id}] "${candidate.job_title}" @ ${candidate.company || "Unknown"} (Score: ${candidate.finalScore}, Queries: ${candidate.matchedQueries.join(", ")})`
      );
      hooks?.onProgress?.({
        kind: "fetching",
        index: detailedNewJobs.length,
        total: targetCount,
        attempted,
        candidates: triage.winners.length,
        title: candidate.job_title,
        company: candidate.company,
      });
      attempted++;
      const details = await fetchLinkedInJobDetails(candidate.job_id, candidate, config, guard);
      if (details && details.description) {
        detailedNewJobs.push(details);
        savedIds.add(candidate.job_id);
        await hooks?.onJob?.(details);
        const primaryQuery = queries[candidate.bestQueryIndex] || candidate.matchedQueries[0];
        if (primaryQuery && perQueryYield[primaryQuery]) {
          perQueryYield[primaryQuery].selected += 1;
        }
      } else if (!guard.stopped) {
        failedIds.add(candidate.job_id);
      }
    }
    recordWinners(
      hooks?.recorder,
      "linkedin",
      triage.winners,
      { saved: savedIds, failed: failedIds, stopped: Boolean(guard.stopped) },
      linkedInJobUrl
    );

    console.log(`[LinkedIn] --- Finished Phase 2: Successfully fetched details for ${detailedNewJobs.length} job(s) ---`);
    return { ...baseMetrics, details_fetched: detailedNewJobs.length };
  }
}

/**
 * Single-query helper retained for CLI diagnostics (`test-scraper.ts`) and single-query runs.
 */
export async function processLinkedInQuery(
  searchQuery: string,
  location: string,
  supabase: SupabaseClient | null | undefined,
  config: LinkedInConfig,
  limit?: number
): Promise<LinkedInFunnelResult> {
  const effectiveLimit = limit && limit > 0 ? limit : 10;
  return runLinkedInGlobalFunnel({
    queries: [searchQuery],
    location,
    supabase,
    config,
    dailyCap: effectiveLimit,
    remainingQuota: effectiveLimit,
    useLlmTriage: false,
  });
}
