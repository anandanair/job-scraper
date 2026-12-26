import type { CareersFutureConfig, ScrapedJob } from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";

const CF_SUGGESTIONS_URL = "https://api.mycareersfuture.gov.sg/v2/skills/suggestions";
const CF_SEARCH_BASE_URL = "https://api.mycareersfuture.gov.sg/v2/search";

interface CFSuggestionsResponse {
  skills?: Array<{ uuid: string; skill?: string }>;
}

interface CFCompany {
  name?: string;
}

export const careersFutureJobUrl = (id: string) => `https://www.mycareersfuture.gov.sg/job/${id}`;

export interface CFSearchResultItem {
  uuid?: string;
  title?: string;
  hiringCompany?: CFCompany;
  postedCompany?: CFCompany;
  metadata?: {
    newPostingDate?: string;
  };
}

interface CFSearchResponse {
  results?: CFSearchResultItem[];
  total?: number;
  _links?: {
    next?: {
      href?: string;
    };
  };
}

interface CFJobDetailResponse {
  uuid?: string;
  title?: string;
  description?: string;
  hiringCompany?: CFCompany;
  postedCompany?: CFCompany;
  positionLevels?: Array<{ position?: string }>;
  salary?: {
    minimum?: number;
    maximum?: number;
    type?: {
      salaryType?: string;
    };
  };
  metadata?: {
    createdAt?: string;
  };
}

export function getCompanyName(item: { hiringCompany?: CFCompany; postedCompany?: CFCompany }): string | null {
  if (item.hiringCompany?.name && item.hiringCompany.name.trim()) {
    return item.hiringCompany.name.trim();
  }
  if (item.postedCompany?.name && item.postedCompany.name.trim()) {
    return item.postedCompany.name.trim();
  }
  return null;
}

/**
 * 1. Fetch skill UUIDs from CareersFuture skills suggestions endpoint.
 */
async function fetchSkillSuggestions(jobTitle: string, timeoutMs: number = 30000): Promise<string[]> {
  try {
    console.log(`[CareersFuture] Fetching skill suggestions for query: '${jobTitle}'`);
    const params = new URLSearchParams();
    params.append("jobTitle", jobTitle);

    const res = await fetch(CF_SUGGESTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      console.warn(`[CareersFuture] Skill suggestions returned status ${res.status}`);
      return [];
    }

    const data = (await res.json()) as CFSuggestionsResponse;
    const uuids = (data.skills || []).map((s) => s.uuid).filter(Boolean);
    console.log(`[CareersFuture] Retrieved ${uuids.length} skill UUIDs for '${jobTitle}'.`);
    return uuids;
  } catch (err) {
    console.warn("[CareersFuture] Error retrieving skill suggestions:", err);
    return [];
  }
}

/**
 * Reads the results page by page (100 jobs each, newest first) and hands each page to `onPage`,
 * which says whether to go on. Returns false when a page couldn't be read. Errors from `onPage`
 * itself are passed on.
 */
export async function searchCareersFuture(
  searchQuery: string,
  config: CareersFutureConfig,
  onPage: (items: CFSearchResultItem[]) => Promise<boolean>,
  maxPages = Infinity
): Promise<boolean> {
  const skillUuids = await fetchSkillSuggestions(searchQuery, config.requestTimeoutSeconds * 1000);

  let currentSearchUrl: string | null = `${CF_SEARCH_BASE_URL}?limit=100&page=0`;
  let totalApiCalls = 0;

  const payload = {
    sessionId: "",
    search: searchQuery,
    categories: config.categories,
    employmentTypes: config.employmentTypes,
    postingCompany: [],
    sortBy: ["new_posting_date"],
    skillUuids,
  };

  while (currentSearchUrl && totalApiCalls < maxPages) {
    totalApiCalls++;
    let data: CFSearchResponse;
    try {
      console.log(`[CareersFuture] API Call ${totalApiCalls}: POST ${currentSearchUrl}`);

      const res = await fetch(currentSearchUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(config.requestTimeoutSeconds * 1000),
      });

      if (!res.ok) {
        console.error(`[CareersFuture] Search returned status ${res.status} on page ${totalApiCalls}`);
        return false;
      }
      data = (await res.json()) as CFSearchResponse;
    } catch (err) {
      console.error("[CareersFuture] Exception during job search pagination:", err);
      return false;
    }

    const pageResults = data.results || [];
    console.log(`[CareersFuture] Page ${totalApiCalls} returned ${pageResults.length} items.`);
    if (totalApiCalls === 1 && typeof data.total === "number") {
      console.log(`[CareersFuture] API reports total potential matching jobs: ${data.total}`);
    }
    if (!(await onPage(pageResults))) break;

    // Check next page link
    const nextHref = data._links?.next?.href;
    currentSearchUrl = nextHref && nextHref.startsWith("http") ? nextHref : null;
  }
  return true;
}

/**
 * 3. Fetch detailed posting for a single CareersFuture job ID.
 */
export async function fetchCareersFutureJobDetails(
  jobId: string,
  timeoutMs: number = 30000,
  /** Called when the job is gone. */
  onGone?: () => void
): Promise<ScrapedJob | null> {
  if (!jobId || !jobId.trim()) return null;

  const apiUrl = `https://api.mycareersfuture.gov.sg/v2/jobs/${jobId.trim()}`;

  try {
    const res = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      if (res.status === 404) {
        console.warn(`[CareersFuture] Job details not found (404) for ID: ${jobId}`);
        onGone?.();
      } else {
        console.error(`[CareersFuture] Job details fetch returned ${res.status} for ID: ${jobId}`);
      }
      return null;
    }

    const jobData = (await res.json()) as CFJobDetailResponse;
    const rawHtml = jobData.description || "";
    const markdown = convertHtmlToMarkdown(rawHtml);

    if (!markdown || !markdown.trim()) {
      console.warn(`[CareersFuture] Empty description after Markdown conversion for ID ${jobId}. Skipping.`);
      return null;
    }

    const finalJobId = jobData.uuid || jobId;
    const descLower = markdown.toLowerCase();
    let workplaceType: "remote" | "hybrid" | "onsite" = "onsite";
    if (descLower.includes("fully remote") || descLower.includes("100% remote") || descLower.includes("work from home")) {
      workplaceType = "remote";
    } else if (descLower.includes("hybrid") || descLower.includes("flexible work")) {
      workplaceType = "hybrid";
    }

    const salaryTypeStr = jobData.salary?.type?.salaryType?.toLowerCase() || "monthly";
    const salaryPeriod = salaryTypeStr.includes("annual") || salaryTypeStr.includes("year")
      ? "year"
      : salaryTypeStr.includes("hour")
        ? "hour"
        : "month";

    return {
      job_id: finalJobId,
      company: getCompanyName(jobData),
      job_title: jobData.title || null,
      location: "Singapore",
      level: jobData.positionLevels?.[0]?.position || "Not applicable",
      provider: "careers_future",
      description: markdown,
      posted_at: jobData.metadata?.createdAt || new Date().toISOString(),
      salary_min: jobData.salary?.minimum ? Number(jobData.salary.minimum) : null,
      salary_max: jobData.salary?.maximum ? Number(jobData.salary.maximum) : null,
      salary_currency: "SGD",
      salary_period: salaryPeriod,
      workplace_type: workplaceType,
      application_url: `https://www.mycareersfuture.gov.sg/job/${finalJobId}`,
    };
  } catch (err) {
    console.error(`[CareersFuture] Error fetching details for job ID ${jobId}:`, err);
    return null;
  }
}
