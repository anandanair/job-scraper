import { ScrapedJob } from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";
import { ExistingJobsCache, findDuplicateJobId } from "./supabase-utils";
import type { SightingRecorder } from "../sightings/recorder";
import { hasWordBoundaryMatch } from "./title-relevance";

interface GreenhouseJobItem {
  id: number | string;
  title?: string;
  location?: { name?: string };
  absolute_url?: string;
  content?: string;
  updated_at?: string;
}

interface LeverJobItem {
  id: string;
  text?: string;
  hostedUrl?: string;
  applyUrl?: string;
  categories?: {
    location?: string;
    commitment?: string;
    team?: string;
  };
  description?: string;
  descriptionPlain?: string;
  createdAt?: number;
}

interface AshbyJobItem {
  id: string;
  title?: string;
  location?: string;
  department?: string;
  employmentType?: string;
  jobUrl?: string;
  isRemote?: boolean;
  descriptionHtml?: string;
  publishedAt?: string;
}

const KNOWN_CONCEPTS: Array<{ name: string; keywords: string[] }> = [
  { name: "full stack", keywords: ["full stack", "fullstack"] },
  { name: "solutions", keywords: ["solutions", "solution", "solutions architect", "solution architect", "solutions engineer", "solution engineer"] },
  { name: "product support", keywords: ["product support", "support engineer", "technical support", "application support", "customer engineer", "database support", "support specialist"] },
  { name: "integration", keywords: ["integration", "integrations", "integration engineer"] },
  { name: "internal tools", keywords: ["internal tools", "tools engineer", "tooling"] },
  { name: "backend", keywords: ["backend", "back end"] },
  { name: "frontend", keywords: ["frontend", "front end"] },
  { name: "devops", keywords: ["devops", "platform", "infrastructure", "sre", "cloud", "site reliability"] },
  { name: "ai / ml", keywords: ["ai", "machine learning", "ml", "nlp", "llm"] },
  { name: "data", keywords: ["data engineer", "data analyst", "data scientist"] },
];

const STOP_WORDS = new Set(["and", "or", "the", "in", "of", "for", "with", "&", "a", "an", "at"]);
const ROLE_WORDS = new Set(["engineer", "developer", "dev", "architect", "programmer", "specialist", "consultant", "lead", "manager", "analyst", "staff", "senior", "junior", "head", "vp", "director"]);
const NON_TECH_REGEX = /\b(nurse|registered nurse|medical|dental|doctor|accountant|accounting|wedding|property manager|real estate|teacher|tutor|flight attendant|human resources|recruiter|recruiting|talent acquisition|business development|sales executive|account executive|general practitioner|compliance administrator|contracts manager|procurement|executive assistant|video producer|marketing manager|operations|growth manager)\b/i;

function normalizeTitle(s: string): string {
  return s.toLowerCase()
    .replace(/\bdeveloper\b/g, "engineer")
    .replace(/\bdev\b/g, "engineer")
    .replace(/\bfullstack\b/g, "full stack")
    .replace(/\bfront[- ]end\b/g, "frontend")
    .replace(/\bback[- ]end\b/g, "backend");
}

export type KeywordMatch = { ok: true; query: string } | { ok: false; reason: "non_tech" | "keyword_mismatch" };

/**
 * Matches a board listing against the user's searches (title plus optional department).
 * Returns the search that matched, or why it didn't.
 */
export function keywordMatch(title: string, keywords: string[], department?: string): KeywordMatch {
  if (!keywords || keywords.length === 0) return { ok: true, query: "" };
  if (NON_TECH_REGEX.test(title)) return { ok: false, reason: "non_tech" };
  const query = matchingKeyword(title, keywords, department);
  return query === null ? { ok: false, reason: "keyword_mismatch" } : { ok: true, query };
}

/** The first search that matches the title or department, or null. */
function matchingKeyword(title: string, keywords: string[], department?: string): string | null {

  const rawTitle = title.toLowerCase();
  const normTitle = normalizeTitle(rawTitle);
  const rawDept = (department || "").toLowerCase();
  const normDept = normalizeTitle(rawDept);
  const combined = rawDept ? `${normTitle} ${normDept}` : normTitle;

  for (const q of keywords) {
    const rawQ = q.trim().toLowerCase();
    if (!rawQ) continue;
    const normQ = normalizeTitle(rawQ);

    // 1. Direct or normalized substring either way
    // Whole-word matching only: substrings let "ai" match "maintenance", "go" match "google".
    if (
      hasWordBoundaryMatch(rawTitle, rawQ) ||
      hasWordBoundaryMatch(normTitle, normQ) ||
      hasWordBoundaryMatch(combined, normQ)
    )
      return q.trim();
    if (normTitle && hasWordBoundaryMatch(normQ, normTitle)) return q.trim();

    // 2. Token overlap: all non-stop, non-role domain tokens in query exist in title/department
    const queryTokens = rawQ.split(/\s+/).filter((w) => !STOP_WORDS.has(w));
    const domainTokens = queryTokens.filter((w) => !ROLE_WORDS.has(w));
    if (domainTokens.length > 0 && domainTokens.every((t) => hasWordBoundaryMatch(combined, t))) {
      return q.trim();
    }

    // 3. Concept matching
    for (const concept of KNOWN_CONCEPTS) {
      const queryMatchesConcept = concept.keywords.some((k) => hasWordBoundaryMatch(rawQ, k));
      if (queryMatchesConcept) {
        if (concept.keywords.some((k) => hasWordBoundaryMatch(combined, k))) return q.trim();
      }
    }
  }

  return null;
}

/** The search a kept listing matched ('' when there are no searches or only its department matched). */
function matchedQuery(title: string | null, keywords: string[]): string {
  if (!title) return "";
  const m = keywordMatch(title, keywords);
  return m.ok ? m.query : "";
}

/** Records a board listing the keyword filter (or an empty description) left out. */
function recordBoardSkip(
  recorder: SightingRecorder | undefined,
  source: string,
  listingId: string,
  title: string,
  company: string,
  url: string,
  reason: "non_tech" | "keyword_mismatch" | "read_failed"
): void {
  recorder?.skip({ listingId, source, title, company, url }, reason);
}

/** Greenhouse sends its HTML escaped ("&lt;p&gt;"), which would leave the tags in the text. */
function greenhouseHtml(content: string | null | undefined): string {
  const html = content || "";
  if (!html.includes("&lt;") || !html.includes("&gt;")) return html;
  return html
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

/**
 * 1. Fetch public jobs directly from a company's Greenhouse job board.
 * E.g. companySlug: "stripe", "figma", "airbnb", "grab", "carousell"
 */
export async function fetchGreenhouseCompanyJobs(
  companySlug: string,
  filterKeywords: string[] = [],
  recorder?: SightingRecorder
): Promise<ScrapedJob[]> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      if (res.status === 404) {
        console.warn(`[Greenhouse] Company slug '${slug}' not found (404).`);
      } else {
        console.warn(`[Greenhouse] Fetch failed for '${slug}': HTTP ${res.status}`);
      }
      return [];
    }

    const data = await res.json();
    const rawJobs: GreenhouseJobItem[] = Array.isArray(data.jobs) ? data.jobs : [];
    const jobs: ScrapedJob[] = [];

    for (const item of rawJobs) {
      const title = item.title?.trim() || "";
      const dept = (item as any).departments?.map((d: any) => d.name).join(" ") || "";
      if (!title) continue;
      const listingId = `gh_${slug}_${item.id}`;
      const company = slug.charAt(0).toUpperCase() + slug.slice(1);
      const listingUrl = item.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${item.id}`;
      const match = keywordMatch(title, filterKeywords, dept);
      if (!match.ok) {
        recordBoardSkip(recorder, "greenhouse", listingId, title, company, listingUrl, match.reason);
        continue;
      }

      const markdown = convertHtmlToMarkdown(greenhouseHtml(item.content));
      if (!markdown || !markdown.trim()) {
        recordBoardSkip(recorder, "greenhouse", listingId, title, company, listingUrl, "read_failed");
        continue;
      }

      const loc = item.location?.name?.trim() || "Remote";
      const descLower = (title + " " + loc + " " + markdown.slice(0, 1000)).toLowerCase();
      const workplaceType: "remote" | "hybrid" | "onsite" = descLower.includes("remote")
        ? "remote"
        : descLower.includes("hybrid")
          ? "hybrid"
          : "onsite";

      jobs.push({
        job_id: `gh_${slug}_${item.id}`,
        company: slug.charAt(0).toUpperCase() + slug.slice(1),
        job_title: title,
        location: loc,
        level: "Not specified",
        provider: "greenhouse",
        description: markdown,
        posted_at: item.updated_at || new Date().toISOString(),
        workplace_type: workplaceType,
        application_url: item.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${item.id}`,
      });
    }

    console.log(`[Greenhouse] Extracted ${jobs.length} matching jobs for company '${slug}'.`);
    return jobs;
  } catch (err: any) {
    console.warn(`[Greenhouse] Error fetching jobs for '${slug}':`, err.message);
    return [];
  }
}

/**
 * 2. Fetch public jobs directly from a company's Lever job board.
 * E.g. companySlug: "canva", "netflix", "spotify"
 */
export async function fetchLeverCompanyJobs(
  companySlug: string,
  filterKeywords: string[] = [],
  recorder?: SightingRecorder
): Promise<ScrapedJob[]> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://api.lever.co/v0/postings/${slug}?mode=json`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      console.warn(`[Lever] Fetch failed for '${slug}': HTTP ${res.status}`);
      return [];
    }

    const rawJobs: LeverJobItem[] = await res.json();
    if (!Array.isArray(rawJobs)) return [];

    const jobs: ScrapedJob[] = [];
    for (const item of rawJobs) {
      const title = item.text?.trim() || "";
      const dept = item.categories?.team || (item.categories as any)?.department || "";
      if (!title) continue;
      const listingId = `lever_${slug}_${item.id}`;
      const company = slug.charAt(0).toUpperCase() + slug.slice(1);
      const listingUrl = item.hostedUrl || item.applyUrl || `https://jobs.lever.co/${slug}/${item.id}`;
      const match = keywordMatch(title, filterKeywords, dept);
      if (!match.ok) {
        recordBoardSkip(recorder, "lever", listingId, title, company, listingUrl, match.reason);
        continue;
      }

      const rawHtml = item.description || "";
      const markdown = convertHtmlToMarkdown(rawHtml);
      if (!markdown || !markdown.trim()) {
        recordBoardSkip(recorder, "lever", listingId, title, company, listingUrl, "read_failed");
        continue;
      }

      const loc = item.categories?.location?.trim() || "Remote";
      const descLower = (title + " " + loc + " " + markdown.slice(0, 1000)).toLowerCase();
      const workplaceType: "remote" | "hybrid" | "onsite" = descLower.includes("remote")
        ? "remote"
        : descLower.includes("hybrid")
          ? "hybrid"
          : "onsite";

      jobs.push({
        job_id: `lever_${slug}_${item.id}`,
        company: slug.charAt(0).toUpperCase() + slug.slice(1),
        job_title: title,
        location: loc,
        level: item.categories?.commitment || "Full-time",
        provider: "lever",
        description: markdown,
        posted_at: item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString(),
        workplace_type: workplaceType,
        application_url: item.hostedUrl || item.applyUrl || `https://jobs.lever.co/${slug}/${item.id}`,
      });
    }

    console.log(`[Lever] Extracted ${jobs.length} matching jobs for company '${slug}'.`);
    return jobs;
  } catch (err: any) {
    console.warn(`[Lever] Error fetching jobs for '${slug}':`, err.message);
    return [];
  }
}

/**
 * 3. Fetch public jobs directly from a company's Ashby job board.
 */
export async function fetchAshbyCompanyJobs(
  companySlug: string,
  filterKeywords: string[] = [],
  recorder?: SightingRecorder
): Promise<ScrapedJob[]> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    const rawJobs: AshbyJobItem[] = Array.isArray(data.jobs) ? data.jobs : [];
    const jobs: ScrapedJob[] = [];

    for (const item of rawJobs) {
      const title = item.title?.trim() || "";
      const dept = item.department || "";
      if (!title) continue;
      const match = keywordMatch(title, filterKeywords, dept);
      if (!match.ok) {
        recordBoardSkip(
          recorder,
          "ashby",
          `ashby_${slug}_${item.id}`,
          title,
          slug.charAt(0).toUpperCase() + slug.slice(1),
          item.jobUrl || `https://jobs.ashbyhq.com/${slug}/${item.id}`,
          match.reason
        );
        continue;
      }

      const rawHtml = item.descriptionHtml || "";
      const markdown = convertHtmlToMarkdown(rawHtml) || `${title} at ${slug}`;
      const loc = item.location?.trim() || (item.isRemote ? "Remote" : "Not specified");

      jobs.push({
        job_id: `ashby_${slug}_${item.id}`,
        company: slug.charAt(0).toUpperCase() + slug.slice(1),
        job_title: title,
        location: loc,
        level: item.employmentType || "Full-time",
        provider: "ashby",
        description: markdown,
        posted_at: item.publishedAt || new Date().toISOString(),
        workplace_type: item.isRemote ? "remote" : "onsite",
        application_url: item.jobUrl || `https://jobs.ashbyhq.com/${slug}/${item.id}`,
      });
    }

    console.log(`[Ashby] Extracted ${jobs.length} matching jobs for company '${slug}'.`);
    return jobs;
  } catch (err: any) {
    console.warn(`[Ashby] Error fetching jobs for '${slug}':`, err.message);
    return [];
  }
}

export interface CompanyPageJob {
  job_id: string;
  title: string;
  company: string;
  location: string | null;
  url: string;
  posted_at: string | null;
}

type CompanyPageSite = "greenhouse" | "lever" | "ashby";

const COMPANY_PAGE_SITES: {
  id: CompanyPageSite;
  prefix: string;
  url: (slug: string) => string;
  read: (body: any, slug: string) => (Omit<CompanyPageJob, "job_id" | "company" | "title"> & { id: string | number; title?: string })[];
}[] = [
  {
    id: "greenhouse",
    prefix: "gh",
    url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
    read: (body, slug) =>
      ((body?.jobs ?? []) as (GreenhouseJobItem & { first_published?: string })[]).map((j) => ({
        id: j.id,
        title: j.title,
        location: j.location?.name?.trim() || null,
        url: j.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${j.id}`,
        posted_at: j.first_published || j.updated_at || null,
      })),
  },
  {
    id: "lever",
    prefix: "lever",
    url: (slug) => `https://api.lever.co/v0/postings/${slug}?mode=json`,
    read: (body, slug) =>
      (Array.isArray(body) ? (body as LeverJobItem[]) : []).map((j) => ({
        id: j.id,
        title: j.text,
        location: j.categories?.location?.trim() || null,
        url: j.hostedUrl || j.applyUrl || `https://jobs.lever.co/${slug}/${j.id}`,
        posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      })),
  },
  {
    id: "ashby",
    prefix: "ashby",
    url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
    read: (body, slug) =>
      ((body?.jobs ?? []) as AshbyJobItem[]).map((j) => ({
        id: j.id,
        title: j.title,
        location: j.location?.trim() || (j.isRemote ? "Remote" : null),
        url: j.jobUrl || `https://jobs.ashbyhq.com/${slug}/${j.id}`,
        posted_at: j.publishedAt || null,
      })),
  },
];

/**
 * Every job on a company's page, without the text: big companies list hundreds of jobs. Looks on
 * Greenhouse, Lever and Ashby in turn. `jobs` is empty when the company has none; null means no
 * site has the company, or none could be read.
 */
export async function listCompanyJobs(companySlug: string): Promise<{ site: CompanyPageSite; jobs: CompanyPageJob[] } | null> {
  const slug = companySlug.trim().toLowerCase();
  let empty: CompanyPageSite | null = null;
  for (const site of COMPANY_PAGE_SITES) {
    try {
      const res = await fetch(site.url(encodeURIComponent(slug)), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const jobs = site.read(await res.json(), slug).flatMap(({ id, title, ...job }) =>
        title?.trim()
          ? [{ ...job, job_id: `${site.prefix}_${slug}_${id}`, title: title.trim(), company: slug.charAt(0).toUpperCase() + slug.slice(1) }]
          : []
      );
      if (jobs.length > 0) return { site: site.id, jobs };
      empty ??= site.id;
    } catch (err) {
      console.warn(`[Company pages] Couldn't read '${slug}' on ${site.id}:`, (err as Error).message);
    }
  }
  return empty ? { site: empty, jobs: [] } : null;
}

/**
 * Dispatches company ATS searches across Greenhouse, Lever, and Ashby.
 */
export async function scrapeTargetCompanies(
  companies: string[],
  filterKeywords: string[] = [],
  limit?: number,
  dedupCache?: Partial<ExistingJobsCache> | null,
  recorder?: SightingRecorder
): Promise<ScrapedJob[]> {
  const allJobs: ScrapedJob[] = [];
  const maxLimit = typeof limit === "number" && limit > 0 ? limit : Infinity;
  const sightingOf = (j: ScrapedJob) => ({
    listingId: j.job_id,
    source: j.provider,
    query: matchedQuery(j.job_title, filterKeywords),
    title: j.job_title,
    company: j.company,
    location: j.location,
    url: j.application_url ?? null,
  });

  for (const company of companies) {
    if (allJobs.length >= maxLimit) break;
    const clean = company.trim().toLowerCase();
    if (!clean) continue;

    // Try Greenhouse first
    let found = await fetchGreenhouseCompanyJobs(clean, filterKeywords, recorder);
    if (found.length === 0) {
      // Try Lever
      found = await fetchLeverCompanyJobs(clean, filterKeywords, recorder);
    }
    if (found.length === 0) {
      // Try Ashby
      found = await fetchAshbyCompanyJobs(clean, filterKeywords, recorder);
    }

    for (const j of found) {
      const matchedJobId = findDuplicateJobId(j.job_id, j.company, j.job_title, dedupCache);
      if (matchedJobId) recorder?.known(sightingOf(j), matchedJobId);
      else allJobs.push(j);
    }
  }
  const kept = allJobs.slice(0, maxLimit);
  if (recorder) {
    for (const j of kept) recorder.saved(sightingOf(j));
    for (const j of allJobs.slice(kept.length)) recorder.skip(sightingOf(j), "daily_cap");
  }
  return kept;
}

/** The functions below call `onGone` when the job isn't on the page any more. */
export interface SingleAtsJobDetails {
  job_id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  workplace_type: "remote" | "hybrid" | "onsite" | null;
  application_url: string;
  provider: "greenhouse" | "lever" | "ashby";
}

/**
 * Fetch a single job directly from Ashby's public job board API.
 * E.g. https://jobs.ashbyhq.com/supabase/62945518-2468-4cf5-9f36-904b60f75183
 */
export async function fetchAshbyJobDetails(
  companySlug: string,
  jobId: string,
  onGone?: () => void
): Promise<SingleAtsJobDetails | null> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 404) onGone?.();
    if (!res.ok) return null;
    const data = await res.json();
    const rawJobs: AshbyJobItem[] = Array.isArray(data.jobs) ? data.jobs : [];
    const item = rawJobs.find(
      (j) => j.id === jobId || String(j.id).toLowerCase() === jobId.toLowerCase()
    );
    if (!item) {
      onGone?.();
      return null;
    }

    const title = item.title?.trim() || "";
    const rawHtml = item.descriptionHtml || "";
    const markdown = convertHtmlToMarkdown(rawHtml) || `${title} at ${slug}`;
    const loc = item.location?.trim() || (item.isRemote ? "Remote" : "Not specified");

    const descLower = (title + " " + loc + " " + markdown.slice(0, 1000)).toLowerCase();
    let workplaceType: "remote" | "hybrid" | "onsite" = "onsite";
    if (item.isRemote === true || descLower.includes("remote")) {
      workplaceType = "remote";
    } else if (descLower.includes("hybrid")) {
      workplaceType = "hybrid";
    }

    const companyFormatted = slug.charAt(0).toUpperCase() + slug.slice(1);

    return {
      job_id: `ashby_${slug}_${item.id}`,
      title,
      company: companyFormatted,
      location: loc,
      description: markdown,
      workplace_type: workplaceType,
      application_url: item.jobUrl || `https://jobs.ashbyhq.com/${slug}/${item.id}`,
      provider: "ashby",
    };
  } catch (err: any) {
    console.warn(`[Ashby] Failed to fetch single job '${jobId}' for '${slug}':`, err.message);
    return null;
  }
}

/**
 * Fetch a single job directly from Greenhouse's public board API.
 * E.g. https://boards.greenhouse.io/stripe/jobs/8172487
 */
export async function fetchGreenhouseJobDetails(
  companySlug: string,
  jobId: string,
  onGone?: () => void
): Promise<SingleAtsJobDetails | null> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${jobId}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 404) onGone?.();
    if (!res.ok) return null;
    const item = await res.json();
    const title = item.title?.trim() || "";
    if (!title) return null;

    const markdown = convertHtmlToMarkdown(greenhouseHtml(item.content)) || `${title} at ${slug}`;
    const loc = item.location?.name?.trim() || "Not specified";

    const descLower = (title + " " + loc + " " + markdown.slice(0, 1000)).toLowerCase();
    let workplaceType: "remote" | "hybrid" | "onsite" = "onsite";
    if (descLower.includes("remote")) {
      workplaceType = "remote";
    } else if (descLower.includes("hybrid")) {
      workplaceType = "hybrid";
    }

    const companyFormatted = slug.charAt(0).toUpperCase() + slug.slice(1);

    return {
      job_id: `gh_${slug}_${item.id}`,
      title,
      company: companyFormatted,
      location: loc,
      description: markdown,
      workplace_type: workplaceType,
      application_url: item.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${item.id}`,
      provider: "greenhouse",
    };
  } catch (err: any) {
    console.warn(`[Greenhouse] Failed to fetch single job '${jobId}' for '${slug}':`, err.message);
    return null;
  }
}

/**
 * Fetch a single job directly from Lever's public postings API.
 * E.g. https://jobs.lever.co/palantir/6ed76ce8-4156-4b60-b120-403538bd66cd
 */
export async function fetchLeverJobDetails(
  companySlug: string,
  jobId: string,
  onGone?: () => void
): Promise<SingleAtsJobDetails | null> {
  const slug = companySlug.trim().toLowerCase();
  const url = `https://api.lever.co/v0/postings/${slug}/${jobId}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 404) onGone?.();
    if (!res.ok) return null;
    const item = await res.json();
    const title = item.text?.trim() || "";
    if (!title) return null;

    let fullHtml = item.description || "";
    if (Array.isArray(item.lists)) {
      for (const list of item.lists) {
        if (list.text) fullHtml += `<h3>${list.text}</h3>`;
        if (list.content) fullHtml += `<ul>${list.content}</ul>`;
      }
    }
    if (item.additional) {
      fullHtml += item.additional;
    }

    const markdown = convertHtmlToMarkdown(fullHtml) || `${title} at ${slug}`;
    const loc = item.categories?.location?.trim() || "Not specified";

    const descLower = (title + " " + loc + " " + markdown.slice(0, 1000)).toLowerCase();
    let workplaceType: "remote" | "hybrid" | "onsite" = "onsite";
    if (item.workplaceType === "remote" || descLower.includes("remote")) {
      workplaceType = "remote";
    } else if (item.workplaceType === "hybrid" || descLower.includes("hybrid")) {
      workplaceType = "hybrid";
    }

    const companyFormatted = slug.charAt(0).toUpperCase() + slug.slice(1);

    return {
      job_id: `lever_${slug}_${item.id}`,
      title,
      company: companyFormatted,
      location: loc,
      description: markdown,
      workplace_type: workplaceType,
      application_url: item.hostedUrl || item.applyUrl || `https://jobs.lever.co/${slug}/${item.id}`,
      provider: "lever",
    };
  } catch (err: any) {
    console.warn(`[Lever] Failed to fetch single job '${jobId}' for '${slug}':`, err.message);
    return null;
  }
}

