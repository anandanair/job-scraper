import * as cheerio from "cheerio";
import { convertHtmlToMarkdown } from "@/lib/scraper/html-to-markdown";

/** What a job page says about itself. Empty strings mean "not found". */
export interface PostingFields {
  title: string;
  company: string;
  /** "Not specified" when unknown. */
  location: string;
  description: string;
  workplaceType: string | null;
}

const NOT_SPECIFIED = "Not specified";

/* JSON-LD is untyped: read it field by field. */
type JsonLd = Record<string, unknown> & {
  title?: unknown;
  description?: unknown;
  jobLocationType?: unknown;
  applicantLocationRequirements?: unknown;
  hiringOrganization?: { name?: unknown };
  jobLocation?: JsonLdPlace | JsonLdPlace[];
};
type JsonLdPlace = { address?: string | { addressLocality?: string; addressRegion?: string; addressCountry?: string } };

const isJobPosting = (c: unknown): c is JsonLd => {
  if (!c || typeof c !== "object") return false;
  const type = (c as Record<string, unknown>)["@type"];
  return type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"));
};

function readJsonLd(posting: JsonLd, out: PostingFields) {
  if (!out.title && posting.title) out.title = String(posting.title).trim();
  if (!out.company && posting.hiringOrganization?.name) out.company = String(posting.hiringOrganization.name).trim();
  if (out.location === NOT_SPECIFIED && posting.jobLocation) {
    const locObj = Array.isArray(posting.jobLocation) ? posting.jobLocation[0] : posting.jobLocation;
    const addr = locObj?.address;
    if (typeof addr === "string") {
      out.location = addr;
    } else if (addr && typeof addr === "object") {
      const parts = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean);
      if (parts.length > 0) out.location = parts.join(", ");
    }
  }
  if (!out.workplaceType && (posting.jobLocationType === "TELECOMMUTE" || posting.applicantLocationRequirements)) {
    out.workplaceType = "remote";
  }
  if (!out.description && posting.description) out.description = convertHtmlToMarkdown(String(posting.description));
}

/**
 * Fills the missing fields from a generic job page: Schema.org JobPosting JSON-LD first, then the
 * page's h1/title, og:site_name and main content. Fields already set are kept.
 */
export function extractPostingFromHtml(html: string, known: PostingFields): PostingFields {
  const out: PostingFields = { ...known };
  const $ = cheerio.load(html);

  $('script[type="application/ld+json"]').each((_, elem) => {
    if (out.description) return;
    try {
      const rawJson = $(elem).html();
      if (!rawJson) return;
      const parsed = JSON.parse(rawJson);
      const candidates = Array.isArray(parsed)
        ? parsed
        : parsed["@graph"] && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];
      const posting = (candidates as unknown[]).find(isJobPosting);
      if (posting) readJsonLd(posting, out);
    } catch {
      // Ignore JSON-LD parse errors
    }
  });

  // Strip non-content tags for the plain HTML fallback
  $("script, style, noscript, nav, footer, header, svg").remove();

  if (!out.title) {
    const h1 = $("h1").first().text().trim();
    const pageTitle = $("title").text().trim();
    out.title = h1 || pageTitle.split(/[-|]/)[0].trim() || "Imported Job";
  }
  if (!out.company) {
    out.company = $('meta[property="og:site_name"]').attr("content") || "Unknown Company";
  }
  if (!out.description) {
    const mainContent = $("main, article, [role='main'], div[class*='job'], div[class*='description']").first();
    const rawBody = mainContent.length > 0 ? mainContent.html() || "" : $("body").html() || "";
    out.description = convertHtmlToMarkdown(rawBody);
  }
  return out;
}
