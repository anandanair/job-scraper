import { fetchAshbyJobDetails, fetchGreenhouseJobDetails, fetchLeverJobDetails, type SingleAtsJobDetails } from "@/lib/scraper/ats-boards";
import { fetchCareersFutureJobDetails } from "@/lib/scraper/careers-future";
import { fetchLinkedInJobDetails } from "@/lib/scraper/linkedin";
import type { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import type { LinkedInConfig, ScrapedJob } from "@/lib/scraper/types";
import type { ClaimedJob } from "./types";

/** Opens one job's page. */

export type ReadResult =
  | { kind: "read"; post: ScrapedJob }
  /** The job isn't there any more, or takes no more applications. */
  | { kind: "gone" }
  | { kind: "failed"; reason: string }
  /** LinkedIn wants us to stop. It isn't this job's fault. */
  | { kind: "stopped" };

/** Shorter texts say too little to judge. */
const MIN_TEXT = 80;

const COMPANY_PAGES = {
  greenhouse: fetchGreenhouseJobDetails,
  lever: fetchLeverJobDetails,
  ashby: fetchAshbyJobDetails,
};

/** "gh_stripe_123" is job 123 of company page "stripe". */
export function companyPageId(listingId: string): { slug: string; id: string } | null {
  const [, slug, id] = /^[a-z]+_(.+)_([^_]+)$/.exec(listingId) ?? [];
  return slug && id ? { slug, id } : null;
}

const fromCompanyPage = (details: SingleAtsJobDetails, job: ClaimedJob): ScrapedJob => ({
  job_id: job.listing_id,
  company: details.company,
  job_title: details.title,
  location: details.location,
  level: "Not specified",
  provider: details.provider,
  description: details.description,
  posted_at: job.posted_at ?? job.found_at,
  workplace_type: details.workplace_type,
  application_url: details.application_url,
});

export async function readPost(
  job: ClaimedJob,
  { linkedinConfig, guard }: { linkedinConfig: LinkedInConfig; guard?: LinkedInRunGuard }
): Promise<ReadResult> {
  let gone = false;
  const onGone = () => void (gone = true);
  let post: ScrapedJob | null = null;

  if (job.source === "linkedin") {
    const card = {
      job_id: job.listing_id,
      job_title: job.title,
      company: job.company,
      location: job.location,
      posted_at: job.posted_at,
    };
    post = await fetchLinkedInJobDetails(job.listing_id, card, linkedinConfig, guard, onGone);
    if (!post && guard?.stopped) return { kind: "stopped" };
  } else if (job.source === "careers_future") {
    post = await fetchCareersFutureJobDetails(job.listing_id, undefined, onGone);
  } else if (job.source === "remote_ok") {
    return { kind: "failed", reason: "RemoteOK sent no text" }; // it comes with the list, so there is no page to open
  } else {
    const at = companyPageId(job.listing_id);
    const details = at ? await COMPANY_PAGES[job.source](at.slug, at.id, onGone) : null;
    post = details && fromCompanyPage(details, job);
  }

  if (gone) return { kind: "gone" };
  if (!post) return { kind: "failed", reason: "The page couldn't be read" };
  if ((post.description ?? "").trim().length < MIN_TEXT) return { kind: "failed", reason: "The page has almost no text" };
  return { kind: "read", post };
}
