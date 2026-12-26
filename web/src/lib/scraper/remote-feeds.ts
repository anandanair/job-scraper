import { ScrapedJob } from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";

interface RemoteOkItem {
  id?: string | number;
  position?: string;
  company?: string;
  location?: string;
  tags?: string[];
  description?: string;
  date?: string;
  url?: string;
  salary_min?: number;
  salary_max?: number;
}

function toScrapedJob(item: RemoteOkItem): ScrapedJob {
  const title = item.position!.trim();
  const company = item.company!.trim();
  return {
    job_id: `remoteok_${item.id}`,
    company,
    job_title: title,
    location: item.location || "Remote Worldwide",
    level: "Not specified",
    provider: "remote_ok",
    description: convertHtmlToMarkdown(item.description || "") || `${title} at ${company}`,
    posted_at: item.date || new Date().toISOString(),
    salary_min: typeof item.salary_min === "number" ? item.salary_min : null,
    salary_max: typeof item.salary_max === "number" ? item.salary_max : null,
    salary_currency: item.salary_min || item.salary_max ? "USD" : null,
    salary_period: item.salary_min || item.salary_max ? "year" : null,
    workplace_type: "remote",
    application_url: item.url || `https://remoteok.com/remote-jobs/${item.id}`,
  };
}

/** Tag lists go back many months, and jobs that old are mostly filled. */
const MAX_AGE_DAYS = 30;

/**
 * One RemoteOK list with the full text of each job: the newest jobs, or the ones with a tag.
 * Null when it couldn't be read.
 */
export async function fetchRemoteOkList(tag: string | null, now: number = Date.now()): Promise<ScrapedJob[] | null> {
  try {
    const res = await fetch(`https://remoteok.com/api${tag ? `?tag=${encodeURIComponent(tag)}` : ""}`, {
      headers: { "User-Agent": "Shortlisted/2.0 (Open Source Job Discovery Engine)", Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const items = res.ok ? await res.json() : null;
    if (!Array.isArray(items)) {
      console.warn(`[RemoteOK] The list${tag ? ` for "${tag}"` : ""} couldn't be read (HTTP ${res.status}).`);
      return null;
    }
    return (items as RemoteOkItem[])
      .filter((item) => item?.id && item.position?.trim() && item.company?.trim()) // the first item is a legal notice
      .filter((item) => !(Date.parse(item.date ?? "") < now - MAX_AGE_DAYS * 86_400_000))
      .map(toScrapedJob);
  } catch (err) {
    console.warn("[RemoteOK] Error fetching remote jobs:", (err as Error).message);
    return null;
  }
}
