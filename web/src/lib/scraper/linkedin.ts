import * as cheerio from "cheerio";
import type { ScrapedJob, CandidateJob, LinkedInConfig } from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";
import { resolveGeoLocation } from "../setup/geoLocations";
import { LinkedInRunGuard, acceptLanguageFor, guardedLinkedInFetch } from "./linkedin-transport";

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

export const linkedInJobUrl = (id: string) => `https://www.linkedin.com/jobs/view/${id}`;

export async function pauseBetweenSearches(guard: LinkedInRunGuard, config: LinkedInConfig): Promise<void> {
  const cushion = guard.slowed ? 10 : 0;
  const seconds = randomBetween(config.searchQueryMinDelay + cushion, config.searchQueryMaxDelay + cushion);
  console.log(`[LinkedIn] Waiting ${seconds.toFixed(2)}s before the next search...`);
  await sleep(seconds * 1000);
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

export interface LinkedInSearchOptions {
  /** Where the last page starts. Pages have 10 jobs. */
  maxStart: number;
  /** Circuit breaker shared across the run; once it trips no more requests are sent. */
  guard: LinkedInRunGuard;
  /** Called when the search ended early because a request failed. */
  onFailed?: () => void;
  /** Gets each page's jobs as they come. The search goes on while it returns true. */
  onPage: (jobs: CandidateJob[]) => Promise<boolean>;
}

/**
 * 1. Fetch job card candidates (ID, title, company, location, posted date) from LinkedIn guest search API.
 * Rate limits are waited out by the guard; a hard block, sign-in wall or spent waiting budget stops it.
 */
export async function fetchLinkedInJobIds(
  searchQuery: string,
  location: string,
  config: LinkedInConfig,
  { maxStart, guard, onFailed, onPage }: LinkedInSearchOptions
): Promise<void> {
  const seenIds = new Set<string>();
  let start = 0;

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
    `[LinkedIn] --- Searching "${searchQuery}" (Location: "${effectiveLocation}", GeoID: ${effectiveGeoId || "none"}, Sort: ${config.sortBy === "recent" ? "Recent" : "Relevance"}, Max Start: ${maxStart}) ---`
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
        onFailed?.();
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
    const page: CandidateJob[] = [];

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
        page.push({
          job_id: jobId,
          job_title: title,
          company,
          location: loc,
          posted_at: postedAt,
        });
      }
    }

    console.log(`[LinkedIn] Added ${page.length} unique job IDs from this page.`);
    if (page.length === 0) {
      console.log("[LinkedIn] Found elements but no new job IDs extracted. End of relevant results.");
      break;
    }

    if (!(await onPage(page))) {
      console.log(`[LinkedIn] Nothing new on the page at start=${start}. Stopping this search.`);
      break;
    }

    start += Math.max(jobElements.length, 10);
  }

  console.log(`[LinkedIn] --- Finished "${searchQuery}": ${seenIds.size} jobs on its pages ---`);
}

/**
 * 2. Fetch detailed information for a single LinkedIn job posting ID.
 * Returns null when the page can't be used; check `guard.stopped` to tell a block from a bad page.
 * Throws ImpersonationUnavailableError when impit can't load.
 * Without a guard it never waits on a rate limit (the job importer must answer quickly);
 * a visit passes its patient guard.
 */
export async function fetchLinkedInJobDetails(
  jobId: string,
  candidateFallback?: CandidateJob,
  config?: LinkedInConfig,
  guard: LinkedInRunGuard = new LinkedInRunGuard({ waitBudgetMs: 0 }),
  /** Called when the job is gone or takes no more applications. */
  onGone?: () => void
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
    onGone?.();
    return null;
  }

  const responseText = result.html;
  if (/no longer accepting applications/i.test(responseText)) onGone?.();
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
