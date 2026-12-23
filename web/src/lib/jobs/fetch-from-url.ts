import { fetchLinkedInJobDetails } from "@/lib/scraper/linkedin";
import { fetchCareersFutureJobDetails } from "@/lib/scraper/careers-future";
import { fetchAshbyJobDetails, fetchGreenhouseJobDetails, fetchLeverJobDetails } from "@/lib/scraper/ats-boards";
import { readTextCapped, safeFetch, UnsafeUrlError } from "@/lib/net/safe-fetch";
import { extractPostingFromHtml, type PostingFields } from "./posting-html";

/**
 * A job posting read from its URL: LinkedIn, CareersFuture, Ashby, Greenhouse and Lever through
 * their own readers, any other page through JSON-LD / HTML. Shared by "Add a job", the spot check
 * and "Check this job".
 */
export interface FetchedPosting extends PostingFields {
  /** The source's own id ("" when the URL isn't from a known site). */
  jobId: string;
  /** linkedin | careers_future | ashby | greenhouse | lever | imported */
  provider: string;
}

/** Details the user already typed: these win over what the page says. */
export interface PostingHints {
  title?: string | null;
  company?: string | null;
  location?: string | null;
  description?: string | null;
  workplaceType?: string | null;
}

const NOT_SPECIFIED = "Not specified";
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

interface SourceDetails {
  job_title?: string | null;
  title?: string | null;
  company?: string | null;
  location?: string | null;
  description?: string | null;
  workplace_type?: string | null;
}

function fill(p: FetchedPosting, d: SourceDetails, provider: string) {
  p.title = p.title || d.job_title || d.title || "";
  p.company = p.company || d.company || "";
  p.location = p.location !== NOT_SPECIFIED ? p.location : d.location || NOT_SPECIFIED;
  p.description = p.description || d.description || "";
  p.workplaceType = p.workplaceType || d.workplace_type || null;
  p.provider = provider;
}

async function fromKnownSites(url: string, p: FetchedPosting) {
  if (url.includes("linkedin.com/jobs")) {
    const id = url.match(/\/jobs\/(?:view\/)?(\d+)/)?.[1];
    if (id) {
      p.jobId = id;
      // A LinkedIn block or missing impit just means "fill in the details by hand".
      const d = await fetchLinkedInJobDetails(id).catch((err) => {
        console.log(`[FetchJob] LinkedIn details unavailable: ${err?.message || err}`);
        return null;
      });
      if (d) fill(p, d, "linkedin");
    }
  }

  if (url.includes("mycareersfuture.gov.sg")) {
    const id = url.match(/\/job\/([a-zA-Z0-9-]+)/)?.[1];
    if (id) {
      p.jobId = id;
      const d = await fetchCareersFutureJobDetails(id);
      if (d) {
        fill(p, d, "careers_future");
        p.location = "Singapore";
      }
    }
  }

  if (!p.description && url.includes("ashbyhq.com")) {
    const m = url.match(/(?:jobs\.)?ashbyhq\.com\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)/i);
    const d = m ? await fetchAshbyJobDetails(m[1], m[2]) : null;
    if (d) {
      p.jobId = d.job_id;
      fill(p, d, "ashby");
    }
  }

  if (!p.description && url.includes("greenhouse.io")) {
    const m =
      url.match(/(?:boards|job-boards)\.greenhouse\.io\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)/i) ||
      url.match(/boards\.greenhouse\.io\/embed\/job_app\?.*for=([a-zA-Z0-9_-]+).*token=(\d+)/i);
    const d = m ? await fetchGreenhouseJobDetails(m[1], m[2]) : null;
    if (d) {
      p.jobId = d.job_id;
      fill(p, d, "greenhouse");
    }
  }

  if (!p.description && url.includes("lever.co")) {
    const m = url.match(/(?:jobs\.)?lever\.co\/([a-zA-Z0-9_-]+)\/([a-f0-9-]+)/i);
    const d = m ? await fetchLeverJobDetails(m[1], m[2]) : null;
    if (d) {
      p.jobId = d.job_id;
      fill(p, d, "lever");
    }
  }
}

/** Any other page: SSRF-guarded fetch (public http(s) only, redirects re-checked, body capped). */
async function fromGenericPage(url: string, p: FetchedPosting): Promise<FetchedPosting> {
  try {
    const res = await safeFetch(url, { headers: BROWSER_HEADERS, timeoutMs: 15000 });
    const contentType = res.headers.get("content-type") || "";
    const isHtml = !contentType || /text\/html|application\/xhtml\+xml/i.test(contentType);
    if (!res.ok || !isHtml) return p;
    const html = await readTextCapped(res, 5 * 1024 * 1024);
    return { ...p, ...extractPostingFromHtml(html, p) };
  } catch (err) {
    if (err instanceof UnsafeUrlError) throw err;
    console.warn("[FetchJob] Could not auto-fetch URL:", err instanceof Error ? err.message : err);
    return p;
  }
}

/**
 * Reads a posting from `url`, keeping any `hints` the user typed. Never throws for a site that's
 * down or blocks us (fields just stay empty); throws UnsafeUrlError for private or non-http URLs.
 */
export async function fetchJobFromUrl(url: string | null | undefined, hints: PostingHints = {}): Promise<FetchedPosting> {
  let posting: FetchedPosting = {
    jobId: "",
    provider: "imported",
    title: hints.title?.trim() || "",
    company: hints.company?.trim() || "",
    location: hints.location?.trim() || NOT_SPECIFIED,
    description: hints.description?.trim() || "",
    workplaceType: hints.workplaceType || null,
  };
  const clean = url?.trim();
  if (!clean) return posting;

  await fromKnownSites(clean, posting);
  if (!posting.description) posting = await fromGenericPage(clean, posting);
  return posting;
}
