import { convertHtmlToMarkdown } from "./html-to-markdown";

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
