import { Impit } from "impit";
import * as cheerio from "cheerio";
import { AtsProviderId } from "@/types";
import { resolveJobListingUrl } from "@/lib/jobs/url";
import { UrlResolutionResult } from "./types";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gh_src",
  "lever-source",
  "lever-origin",
  "trk",
  "trkInfo",
  "refId",
  "trackingId",
  "currentJobId",
  "eBP",
  "recommendedFlavor",
  "ref",
  "source",
]);

let guestClient: Impit | null = null;
function getGuestClient(): Impit {
  if (!guestClient) {
    guestClient = new Impit({ browser: "chrome" });
  }
  return guestClient;
}

/**
 * Normalizes an ATS or job application URL for reliable duplicate detection.
 * Preserves job-identifying query params like `gh_jid` or `token`, while stripping tracking params.
 */
export function normalizeCanonicalApplyUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.hostname = parsed.hostname.toLowerCase();
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key) || key.toLowerCase().startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }
    // Normalize Lever /apply suffix so posting URL and apply URL match
    let pathname = parsed.pathname.replace(/\/+$/, "");
    if (/lever\.co$/i.test(parsed.hostname) && pathname.endsWith("/apply")) {
      pathname = pathname.slice(0, -"/apply".length);
    }
    parsed.pathname = pathname || "/";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Maps any job or application URL to its underlying ATS provider.
 */
export function detectAtsProviderFromUrl(rawUrl: string): AtsProviderId {
  const url = (rawUrl || "").trim();
  if (!url) return "generic";

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (
      host.includes("greenhouse.io") ||
      host === "grnh.se" ||
      host.endsWith(".grnh.se") ||
      parsed.searchParams.has("gh_jid")
    ) {
      return "greenhouse";
    }
    if (host === "jobs.lever.co" || host.endsWith(".lever.co")) {
      return "lever";
    }
    if (host === "jobs.ashbyhq.com" || host.endsWith(".ashbyhq.com")) {
      return "ashby";
    }
    if (
      host.includes("myworkdayjobs.com") ||
      host.includes("myworkdaysite.com") ||
      host.includes("myworkday.com")
    ) {
      return "workday";
    }
    if (host.includes("linkedin.com")) {
      return "linkedin_easy_apply";
    }
    if (host.includes("mycareersfuture.gov.sg")) {
      return "unsupported_singpass";
    }
  } catch {
    // Fallback substring checks
    const lower = url.toLowerCase();
    if (lower.includes("greenhouse.io") || lower.includes("gh_jid=")) return "greenhouse";
    if (lower.includes("lever.co")) return "lever";
    if (lower.includes("ashbyhq.com")) return "ashby";
    if (lower.includes("myworkdayjobs.com")) return "workday";
    if (lower.includes("linkedin.com/jobs")) return "linkedin_easy_apply";
    if (lower.includes("mycareersfuture.gov.sg")) return "unsupported_singpass";
  }

  return "generic";
}

function unwrapRedirectUrl(rawHref: string): string {
  const cleaned = rawHref.replace(/&amp;/g, "&").trim();
  try {
    const parsed = new URL(cleaned, "https://www.linkedin.com");
    const inner =
      parsed.searchParams.get("url") ||
      parsed.searchParams.get("redirectUrl") ||
      parsed.searchParams.get("sessionRedirect");
    if (inner && inner.startsWith("http")) {
      return inner;
    }
    return parsed.toString();
  } catch {
    return cleaned;
  }
}

async function tryResolveLinkedInGuestExternalUrl(jobId: string): Promise<string | null> {
  const cleanId = (jobId || "").replace(/\D+/g, "");
  if (!cleanId) return null;

  try {
    const res = await getGuestClient().fetch(
      `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${cleanId}`,
      {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      }
    );
    if (!res.ok) return null;
    const html = await res.text();
    const $ = cheerio.load(html);

    // 1. LinkedIn guest pages often embed external apply URL inside <code id="applyUrl"><!--"https://..."--></code>
    const applyCodeHtml = $("#applyUrl").html() || "";
    const codeMatch = applyCodeHtml.match(/https?:\/\/[^"'\s<>]+/);
    if (codeMatch && codeMatch[0]) {
      const unwrapped = unwrapRedirectUrl(codeMatch[0]);
      if (!unwrapped.includes("linkedin.com")) {
        return unwrapped;
      }
    }

    // 2. Fallback: explicit off-site apply anchor
    const applyHref =
      $("a.apply-button[href], a[data-tracking-control-name*='apply'][href]")
        .first()
        .attr("href") || "";
    if (applyHref) {
      const unwrapped = unwrapRedirectUrl(applyHref);
      if (unwrapped.startsWith("http") && !unwrapped.includes("linkedin.com")) {
        return unwrapped;
      }
    }
  } catch {
    // Non-fatal; browser inspection will decide Easy Apply vs External Apply
  }
  return null;
}

async function tryResolveCareersFutureExternalUrl(jobIdOrUrl: string): Promise<string | null> {
  let uuid = (jobIdOrUrl || "").trim();
  const urlMatch = uuid.match(/\/job\/([a-zA-Z0-9-]+)/);
  if (urlMatch && urlMatch[1]) {
    uuid = urlMatch[1];
  }
  if (!uuid) return null;

  try {
    const res = await fetch(`https://api.mycareersfuture.gov.sg/v2/jobs/${uuid}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = await res.json();

    const candidates = [
      data?.applicationUrl,
      data?.externalUrl,
      data?.applyUrl,
      data?.redirectUrl,
      data?.metadata?.jobPostUrl,
      data?.metadata?.externalApplyUrl,
      data?.screeningQuestions?.externalUrl,
    ].filter((u): u is string => typeof u === "string" && u.startsWith("http"));

    for (const candidate of candidates) {
      if (!candidate.toLowerCase().includes("mycareersfuture.gov.sg")) {
        return candidate;
      }
    }
  } catch {
    // Non-fatal
  }
  return null;
}

/**
 * Strictly on-demand ATS URL resolver executed only when a user initiates an Auto Apply session.
 * Never runs during scheduled `npm run scrape`.
 */
export async function resolveApplicationDestinationOnDemand(job: {
  job_id: string;
  provider?: string | null;
  application_url?: string | null;
}): Promise<UrlResolutionResult> {
  const initialUrl = resolveJobListingUrl(job);
  if (!initialUrl) {
    return {
      atsProvider: "generic",
      targetUrl: "",
      canonicalUrl: "",
      resolvedExternally: false,
      needsBrowserInspect: false,
      unsupportedReason:
        "Auto Apply is disabled because this job does not have an application URL.",
    };
  }

  const directProvider = detectAtsProviderFromUrl(initialUrl);

  // Direct ATS links (Greenhouse, Lever, Ashby, Workday) need no external hop
  if (
    directProvider === "greenhouse" ||
    directProvider === "lever" ||
    directProvider === "ashby" ||
    directProvider === "workday"
  ) {
    return {
      atsProvider: directProvider,
      targetUrl: initialUrl,
      canonicalUrl: normalizeCanonicalApplyUrl(initialUrl),
      resolvedExternally: false,
      needsBrowserInspect: false,
    };
  }

  // LinkedIn: check guest HTML for external ATS link first; else let real Chrome CDP inspect Easy Apply vs External Apply
  if (directProvider === "linkedin_easy_apply" || job.provider === "linkedin") {
    const extUrl = await tryResolveLinkedInGuestExternalUrl(job.job_id);
    if (extUrl) {
      const resolvedProvider = detectAtsProviderFromUrl(extUrl);
      return {
        atsProvider: resolvedProvider,
        targetUrl: extUrl,
        canonicalUrl: normalizeCanonicalApplyUrl(extUrl),
        resolvedExternally: true,
        needsBrowserInspect: false,
      };
    }

    return {
      atsProvider: "linkedin_easy_apply",
      targetUrl: initialUrl,
      canonicalUrl: normalizeCanonicalApplyUrl(initialUrl),
      resolvedExternally: false,
      needsBrowserInspect: true,
    };
  }

  // CareersFuture: resolve external ATS link if configured; otherwise Singpass native apply is unsupported
  if (directProvider === "unsupported_singpass" || job.provider === "careers_future") {
    const extUrl = await tryResolveCareersFutureExternalUrl(initialUrl || job.job_id);
    if (extUrl) {
      const resolvedProvider = detectAtsProviderFromUrl(extUrl);
      return {
        atsProvider: resolvedProvider,
        targetUrl: extUrl,
        canonicalUrl: normalizeCanonicalApplyUrl(extUrl),
        resolvedExternally: true,
        needsBrowserInspect: false,
      };
    }

    return {
      atsProvider: "unsupported_singpass",
      targetUrl: initialUrl,
      canonicalUrl: normalizeCanonicalApplyUrl(initialUrl),
      resolvedExternally: false,
      needsBrowserInspect: false,
      unsupportedReason:
        "This MyCareersFuture posting requires Singpass national digital identity login and 2FA. JobTrack opens it for manual application.",
    };
  }

  return {
    atsProvider: directProvider,
    targetUrl: initialUrl,
    canonicalUrl: normalizeCanonicalApplyUrl(initialUrl),
    resolvedExternally: false,
    needsBrowserInspect: false,
  };
}
