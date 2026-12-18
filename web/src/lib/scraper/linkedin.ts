import * as cheerio from "cheerio";
import { BrowserHttpClient, createBrowserHttpClient } from "../impit-client";
import {
  ScrapedJob,
  CandidateJob,
  LinkedInConfig,
  LinkedInFunnelMetrics,
  LinkedInFunnelResult,
  FunnelHooks,
} from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";
import { SupabaseClient } from "@supabase/supabase-js";
import { getExistingJobsCache } from "./supabase-utils";
import { resolveGeoLocation } from "../setup/geoLocations";
import { triageLinkedInCandidates } from "./linkedin-triage";
import type { QueryCandidateBatch } from "./title-relevance";
import type { DreamJobProfile, Resume } from "@/types";

let linkedinSession: BrowserHttpClient | null = null;

function getLinkedInClient(): BrowserHttpClient {
  if (!linkedinSession) {
    linkedinSession = createBrowserHttpClient({
      label: "LinkedIn",
      onImpitReady: () => {
        console.log("[LinkedIn] Initialized persistent Impit Chrome session with native TLS/JA4 impersonation.");
      },
    });
  }
  return linkedinSession;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

export interface FetchLinkedInPhase1Options {
  existingIds?: Set<string>;
  companyTitleKeys?: Set<string>;
  targetBuffer?: number;
  adaptiveMaxStart?: number;
  onRateLimit?: () => void;
  /** Called when a 429 makes us wait before retrying (seconds, retry attempt, max attempts). */
  onCooldown?: (seconds: number, attempt: number, maxAttempts: number) => void;
}

/**
 * 1. Fetch job card candidates (ID, title, company, location) from LinkedIn guest search API.
 * Supports adaptive pagination: stops early once enough unseen candidates are found, or paginates deeper (up to adaptiveMaxStart) when yield is low.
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
  let unseenFound = 0;
  let hadRateLimit = false;

  // Resolve canonical location and prevent stale/mismatched Singapore Geo ID
  const resolved = resolveGeoLocation(location, config.geoId);
  const effectiveLocation = resolved.name || location;
  const effectiveGeoId = resolved.geoId || (String(config.geoId) !== "102454443" ? config.geoId : "");
  const geoIdParam = effectiveGeoId ? `&geoId=${encodeURIComponent(String(effectiveGeoId))}` : "";

  const fWtParam = config.f_WT ? `&f_WT=${encodeURIComponent(config.f_WT)}` : "";
  const sortByParam = `&sortBy=${config.sortBy === "recent" ? "DD" : "R"}`;
  const client = getLinkedInClient();

  console.log(
    `[LinkedIn] --- Phase 1: Scraping Candidate IDs for "${searchQuery}" (Location: "${effectiveLocation}", GeoID: ${effectiveGeoId || "none"}, Sort: ${config.sortBy === "recent" ? "Recent" : "Relevance"}, Max Start: ${maxStart}) ---`
  );

  while (start <= maxStart) {
    const targetUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(
      searchQuery
    )}&location=${encodeURIComponent(effectiveLocation)}${geoIdParam}&f_TPR=${config.jobPostingDate}&f_JT=${
      config.jobType
    }${fWtParam}${sortByParam}&start=${start}`;

    if (start > 0) {
      const sleepTime = hadRateLimit ? randomBetween(15.0, 24.0) : randomBetween(8.0, 16.0);
      console.log(`[LinkedIn] Waiting for ${sleepTime.toFixed(2)}s before next search page...`);
      await sleep(sleepTime * 1000);
    }

    console.log(`[LinkedIn] Scraping URL: ${targetUrl}`);

    let responseText: string | null = null;
    let retries = 0;

    while (retries <= config.maxRetries) {
      try {
        const res = await client.fetch(targetUrl, {
          method: "GET",
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "same-origin",
            "Upgrade-Insecure-Requests": "1",
          },
        });

        if (res.status === 429) {
          hadRateLimit = true;
          adaptiveOptions?.onRateLimit?.();
          retries++;
          if (retries <= config.maxRetries) {
            const waitTime = config.retryDelaySeconds * Math.pow(2, retries - 1) + randomBetween(2, 8);
            console.warn(`[LinkedIn] HTTP 429: Too Many Requests. Cooling down attempt ${retries}/${config.maxRetries} for ${waitTime.toFixed(2)}s...`);
            adaptiveOptions?.onCooldown?.(waitTime, retries, config.maxRetries);
            await sleep(waitTime * 1000);
            continue;
          } else {
            console.error(`[LinkedIn] HTTP 429 exceeded maximum retries (${config.maxRetries}).`);
            break;
          }
        }

        if (!res.ok) {
          console.error(`[LinkedIn] HTTP Error fetching search page: Status ${res.status}`);
          break;
        }

        responseText = await res.text();
        break;
      } catch (err) {
        console.error(`[LinkedIn] Request exception while fetching search page:`, err);
        break;
      }
    }

    if (!responseText || !responseText.trim()) {
      console.log(`[LinkedIn] Received empty response at start=${start}. Stopping pagination.`);
      break;
    }

    const $ = cheerio.load(responseText);
    const jobElements = $("li").toArray();

    if (jobElements.length === 0) {
      console.log(`[LinkedIn] No job listings ('li' elements) found on page at start=${start}. Stopping.`);
      break;
    }

    console.log(`[LinkedIn] Found ${jobElements.length} potential job elements on this page.`);
    let jobsFoundThisIteration = 0;

    for (const el of jobElements) {
      const $el = $(el);
      const baseCard = $el.find("div.base-card");
      const jobUrn = baseCard.attr("data-entity-urn");

      if (jobUrn && jobUrn.includes("jobPosting:")) {
        try {
          const parts = jobUrn.split(":");
          const jobId = parts[3];

          if (jobId && !seenIds.has(jobId)) {
            const title = $el.find("h3.base-search-card__title").text().trim() || null;
            const company = $el.find("h4.base-search-card__subtitle").text().trim() || null;
            const loc = $el.find("span.job-search-card__location").text().trim() || null;

            seenIds.add(jobId);
            candidateJobs.push({
              job_id: jobId,
              job_title: title,
              company,
              location: loc,
            });
            jobsFoundThisIteration++;

            const isKnownId = existingIds?.has(jobId) ?? false;
            const comboKey = company && title ? `${company.toLowerCase()}:::${title.toLowerCase()}` : null;
            const isKnownCombo = comboKey ? (companyTitleKeys?.has(comboKey) ?? false) : false;
            if (!isKnownId && !isKnownCombo) {
              unseenFound++;
            }
          }
        } catch (parseErr) {
          console.warn(`[LinkedIn] Could not parse job ID from URN: ${jobUrn}`, parseErr);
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

    if (hadRateLimit && typeof targetBuffer === "number" && unseenFound >= Math.min(8, targetBuffer)) {
      console.log(
        `[LinkedIn] Stopping pagination after page with ${unseenFound} unseen candidates due to prior HTTP 429 throttle.`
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
 */
export async function fetchLinkedInJobDetails(
  jobId: string,
  candidateFallback?: CandidateJob,
  config?: LinkedInConfig,
  /** Called when a 429 makes us wait before retrying (seconds, retry attempt, max attempts). */
  onCooldown?: (seconds: number, attempt: number, maxAttempts: number) => void
): Promise<ScrapedJob | null> {
  const minDelay = config?.detailFetchMinDelay ?? 12.0;
  const maxDelay = config?.detailFetchMaxDelay ?? 22.0;
  const maxRetries = config?.maxRetries ?? 3;
  const retryDelay = config?.retryDelaySeconds ?? 60;

  const sleepTime = randomBetween(minDelay, maxDelay);
  console.log(`[LinkedIn] Waiting ${sleepTime.toFixed(2)}s before fetching details for job ID: ${jobId}...`);
  await sleep(sleepTime * 1000);

  const detailUrl = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId}`;
  const client = getLinkedInClient();

  let responseText: string | null = null;
  let retries = 0;

  while (retries <= maxRetries) {
    try {
      const res = await client.fetch(detailUrl, {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });

      if (res.status === 429) {
        retries++;
        if (retries <= maxRetries) {
          const waitTime = retryDelay * Math.pow(2, retries - 1) + randomBetween(2, 8);
          console.warn(`[LinkedIn] HTTP 429 on job ID ${jobId}. Cooling down attempt ${retries}/${maxRetries} for ${waitTime.toFixed(2)}s...`);
          onCooldown?.(waitTime, retries, maxRetries);
          await sleep(waitTime * 1000);
          continue;
        } else {
          console.error(`[LinkedIn] HTTP 429 exceeded retries for job ID ${jobId}.`);
          return null;
        }
      }

      if (!res.ok) {
        console.error(`[LinkedIn] HTTP error ${res.status} fetching details for job ID ${jobId}.`);
        return null;
      }

      responseText = await res.text();
      break;
    } catch (err) {
      console.error(`[LinkedIn] Exception fetching details for job ID ${jobId}:`, err);
      return null;
    }
  }

  if (!responseText || !responseText.trim()) {
    console.warn(`[LinkedIn] Empty response text for job ID ${jobId}.`);
    return null;
  }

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
      posted_at: new Date().toISOString(),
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

/**
 * Smart Global LinkedIn Funnel:
 * 1. Runs adaptive Phase 1 across ALL configured queries first.
 * 2. Merges, deduplicates, and triages the global pool (deterministic + optional 1-call LLM title triage).
 * 3. Applies a strict quality floor and fetches Phase 2 job details ONLY for top qualifying candidates.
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
  } = options;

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

  const { existingIds, companyTitleKeys } = await getExistingJobsCache(supabase);
  const targetBuffer = Math.max(10, Math.ceil((remainingQuota * 2) / queries.length));
  const adaptiveMaxStart = Math.max(config.maxStart, 50);

  const batches: QueryCandidateBatch[] = [];
  const perQueryYield: Record<string, { raw: number; selected: number }> = {};
  let rateLimitedInPhase1 = false;

  for (let i = 0; i < queries.length; i++) {
    const query = queries[i];
    console.log(`\n------------------------------------------------------------`);
    console.log(`[LinkedIn] Phase 1 Query (${i + 1}/${queries.length}): "${query}" (Adaptive buffer: ${targetBuffer})`);
    console.log(`------------------------------------------------------------`);
    hooks?.onProgress?.({ kind: "searching", query, index: i, total: queries.length });

    const candidates = await fetchLinkedInJobIds(query, location, config, {
      existingIds,
      companyTitleKeys,
      targetBuffer,
      adaptiveMaxStart,
      onRateLimit: () => {
        rateLimitedInPhase1 = true;
        hooks?.onProgress?.({ kind: "rate_limited" });
      },
      onCooldown: (seconds, attempt, maxAttempts) =>
        hooks?.onProgress?.({ kind: "cooling_down", seconds, attempt, maxAttempts }),
    });

    batches.push({ query, queryIndex: i, candidates });
    perQueryYield[query] = { raw: candidates.length, selected: 0 };

    if (i < queries.length - 1) {
      const cushion = rateLimitedInPhase1 ? 10 : 0;
      const queryDelay = randomBetween(config.searchQueryMinDelay + cushion, config.searchQueryMaxDelay + cushion);
      console.log(`[LinkedIn] Waiting ${queryDelay.toFixed(2)}s before next Phase 1 query...`);
      await sleep(queryDelay * 1000);
    }
  }

  console.log(`\n[LinkedIn] --- Global Hybrid Triage (Strictness: ${strictness}) ---`);
  hooks?.onProgress?.({
    kind: "triaging",
    candidates: batches.reduce((sum, b) => sum + b.candidates.length, 0),
  });
  const triage = await triageLinkedInCandidates({
    batches,
    queries,
    existingIds,
    companyTitleKeys,
    baseResume,
    dreamJobProfile,
    strictness,
    useLlmTriage,
  });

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

  if (triage.winners.length === 0) {
    console.log("[LinkedIn Funnel] No candidates cleared the strict quality floor. Skipping Phase 2.");
    return {
      jobs: [],
      metrics: {
        ...emptyMetrics,
        queries_executed: queries.length,
        discovered_raw: triage.discoveredRaw,
        unique_candidates: triage.uniqueCandidates,
        skipped_already_in_db: triage.skippedAlreadyInDb,
        hard_rejected: triage.hardRejected,
        llm_triage_used: triage.llmTriageUsed,
        passed_quality_floor: 0,
        rejected_below_floor: triage.rejectedBelowFloor,
        per_query_yield: perQueryYield,
        sample_rejections: triage.sampleRejections,
      },
    };
  }

  const targetCount = Math.min(remainingQuota, triage.winners.length);
  if (targetCount < remainingQuota) {
    console.log(
      `[LinkedIn Funnel] Strict quality floor found ${triage.winners.length}/${remainingQuota} qualifying jobs (skipping ${triage.rejectedBelowFloor} lower-fit candidates).`
    );
  }

  console.log(`\n[LinkedIn] --- Phase 2: Fetching Job Details (Target: up to ${targetCount} of ${triage.winners.length} Qualifying Jobs) ---`);
  const detailedNewJobs: ScrapedJob[] = [];

  let attempted = 0;
  for (const candidate of triage.winners) {
    if (detailedNewJobs.length >= remainingQuota) {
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
    const details = await fetchLinkedInJobDetails(candidate.job_id, candidate, config, (seconds, attempt, maxAttempts) =>
      hooks?.onProgress?.({ kind: "cooling_down", seconds, attempt, maxAttempts })
    );
    if (details && details.description) {
      detailedNewJobs.push(details);
      await hooks?.onJob?.(details);
      const primaryQuery = queries[candidate.bestQueryIndex] || candidate.matchedQueries[0];
      if (primaryQuery && perQueryYield[primaryQuery]) {
        perQueryYield[primaryQuery].selected += 1;
      }
    }
  }

  console.log(`[LinkedIn] --- Finished Phase 2: Successfully fetched details for ${detailedNewJobs.length} job(s) ---`);

  return {
    jobs: detailedNewJobs,
    metrics: {
      queries_executed: queries.length,
      strictness,
      sort_by: sortBy,
      discovered_raw: triage.discoveredRaw,
      unique_candidates: triage.uniqueCandidates,
      skipped_already_in_db: triage.skippedAlreadyInDb,
      hard_rejected: triage.hardRejected,
      llm_triage_used: triage.llmTriageUsed,
      passed_quality_floor: triage.passedQualityFloor,
      rejected_below_floor: triage.rejectedBelowFloor,
      details_fetched: detailedNewJobs.length,
      jobs_saved: 0,
      daily_cap: dailyCap,
      remaining_quota: remainingQuota,
      per_query_yield: perQueryYield,
      sample_rejections: triage.sampleRejections,
    },
  };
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
): Promise<ScrapedJob[]> {
  const effectiveLimit = limit && limit > 0 ? limit : 10;
  const result = await runLinkedInGlobalFunnel({
    queries: [searchQuery],
    location,
    supabase,
    config,
    dailyCap: effectiveLimit,
    remainingQuota: effectiveLimit,
    useLlmTriage: false,
  });
  return result.jobs;
}
