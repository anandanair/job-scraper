import { createBrowserHttpClient } from "@/lib/impit-client";
import * as cheerio from "cheerio";

const browserClient = createBrowserHttpClient({ label: "CompanyIntel:WebSearch" });

export type SearchRung = "brave" | "ddg" | "startpage";
export type RungState = "ok" | "empty" | "error" | "throttled" | "blocked";
export type FreshnessWindow = "month" | "week" | "any";

export interface WebSearchResult {
  title: string;
  link: string;
  snippet: string;
  date?: string | null;
  rung: SearchRung;
}

const RUNGS: SearchRung[] = ["brave", "ddg", "startpage"];

export class RungHealth {
  private states = new Map<SearchRung, RungState>();

  usable(rung: SearchRung): boolean {
    const state = this.states.get(rung);
    return state !== "blocked" && state !== "throttled";
  }

  record(rung: SearchRung, state: RungState): void {
    const prev = this.states.get(rung);
    if (prev !== "blocked" && prev !== "throttled") {
      this.states.set(rung, state);
    }
  }

  snapshot(): Record<string, RungState> {
    const out: Record<string, RungState> = {};
    for (const [k, v] of this.states.entries()) {
      out[k] = v;
    }
    return out;
  }
}

function unwrapDuckDuckGoUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    if (rawUrl.includes("uddg=")) {
      const match = rawUrl.match(/uddg=([^&]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]);
      }
    }
    if (rawUrl.startsWith("//")) {
      return `https:${rawUrl}`;
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function parseRelativeDateText(raw: string): string | null {
  const text = (raw || "").trim().replace(/\s*[-·—]\s*$/, "");
  if (!text) return null;

  const rel = text.match(/^(\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/i);
  if (rel) {
    const n = parseInt(rel[1], 10);
    const unit = rel[2].toLowerCase();
    const daysMap: Record<string, number> = {
      minute: 0,
      hour: 0,
      day: 1,
      week: 7,
      month: 30,
      year: 365,
    };
    const d = new Date(Date.now() - n * (daysMap[unit] ?? 0) * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  }

  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

const DEFAULT_HEADERS = {
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Ch-Ua": '"Chromium";v="128", "Not;A=Brand";v="24", "Google Chrome";v="128"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Upgrade-Insecure-Requests": "1",
};

async function searchBraveHtml(
  query: string,
  freshness: FreshnessWindow,
  health: RungHealth
): Promise<WebSearchResult[]> {
  const params = new URLSearchParams({ q: query, source: "web" });
  if (freshness === "month") params.set("tf", "pm");
  else if (freshness === "week") params.set("tf", "pw");

  const url = `https://search.brave.com/search?${params.toString()}`;
  try {
    const res = await browserClient.fetch(url, {
      signal: AbortSignal.timeout(9000),
      headers: DEFAULT_HEADERS,
    });
    if (res.status === 403 || res.status === 429) {
      health.record("brave", res.status === 429 ? "throttled" : "blocked");
      return [];
    }
    if (!res.ok) {
      health.record("brave", "error");
      return [];
    }
    const html = await res.text();
    if (html.includes("captcha") || html.includes("PoW")) {
      health.record("brave", "throttled");
      return [];
    }

    const $ = cheerio.load(html);
    const results: WebSearchResult[] = [];
    $('[data-type="web"]').each((_, el) => {
      const anchor = $(el).find('a[href^="http"]').first();
      const link = anchor.attr("href") || "";
      const title =
        $(el).find(".title, .snippet-title").first().text().replace(/\s+/g, " ").trim() ||
        anchor.text().replace(/\s+/g, " ").trim();
      const snippet = $(el)
        .find(".content, .snippet-description, .generic-snippet")
        .first()
        .text()
        .replace(/\s+/g, " ")
        .trim();
      const ageText = $(el).find(".t-secondary").first().text().trim();

      if (title && link && snippet) {
        results.push({
          title,
          link,
          snippet,
          date: parseRelativeDateText(ageText),
          rung: "brave",
        });
      }
    });

    health.record("brave", results.length > 0 ? "ok" : "empty");
    return results;
  } catch {
    health.record("brave", "error");
    return [];
  }
}

async function searchDuckDuckGoHtml(
  query: string,
  freshness: FreshnessWindow,
  health: RungHealth
): Promise<WebSearchResult[]> {
  const params = new URLSearchParams({ q: query });
  if (freshness === "month") params.set("df", "m");
  else if (freshness === "week") params.set("df", "w");

  const url = `https://html.duckduckgo.com/html/?${params.toString()}`;
  try {
    const res = await browserClient.fetch(url, {
      signal: AbortSignal.timeout(9000),
      headers: DEFAULT_HEADERS,
    });
    if (res.status === 202 || res.status === 429) {
      health.record("ddg", "throttled");
      return [];
    }
    if (res.status === 403) {
      health.record("ddg", "blocked");
      return [];
    }
    if (!res.ok) {
      health.record("ddg", "error");
      return [];
    }

    const html = await res.text();
    if (html.includes("anomaly-modal")) {
      health.record("ddg", "throttled");
      return [];
    }

    const $ = cheerio.load(html);
    const results: WebSearchResult[] = [];
    $(".result").each((_, el) => {
      const title = $(el).find(".result__title").text().replace(/\s+/g, " ").trim();
      const snippet = $(el).find(".result__snippet").text().replace(/\s+/g, " ").trim();
      const rawLink =
        $(el).find(".result__url").attr("href") ||
        $(el).find("a.result__title").attr("href") ||
        "";
      const link = unwrapDuckDuckGoUrl(rawLink);
      if (title && snippet && link) {
        results.push({ title, link, snippet, date: null, rung: "ddg" });
      }
    });

    health.record("ddg", results.length > 0 ? "ok" : "empty");
    return results;
  } catch {
    health.record("ddg", "error");
    return [];
  }
}

async function searchStartpageHtml(
  query: string,
  freshness: FreshnessWindow,
  health: RungHealth
): Promise<WebSearchResult[]> {
  const params = new URLSearchParams({ query, cat: "web", language: "english" });
  if (freshness === "month") params.set("with_date", "m");
  else if (freshness === "week") params.set("with_date", "w");

  const url = `https://www.startpage.com/sp/search?${params.toString()}`;
  try {
    const res = await browserClient.fetch(url, {
      signal: AbortSignal.timeout(9000),
      headers: DEFAULT_HEADERS,
    });
    if (res.status === 403 || res.status === 429) {
      health.record("startpage", res.status === 429 ? "throttled" : "blocked");
      return [];
    }
    if (!res.ok) {
      health.record("startpage", "error");
      return [];
    }
    const html = await res.text();
    if (html.includes('"challenge":{"issuedAt"')) {
      health.record("startpage", "throttled");
      return [];
    }

    const $ = cheerio.load(html);
    const results: WebSearchResult[] = [];
    $(".w-gl__result, .result").each((_, el) => {
      const anchor = $(el).find("a.w-gl__result-title, a.result-link").first();
      const link = anchor.attr("href") || "";
      const title = anchor.text().replace(/\s+/g, " ").trim();
      const snippet = $(el).find(".w-gl__description, p").first().text().replace(/\s+/g, " ").trim();
      if (title && link.startsWith("http") && snippet) {
        results.push({ title, link, snippet, date: null, rung: "startpage" });
      }
    });

    health.record("startpage", results.length > 0 ? "ok" : "empty");
    return results;
  } catch {
    health.record("startpage", "error");
    return [];
  }
}

/**
 * Resilient keyless web search across Brave -> DuckDuckGo -> Startpage.
 */
export async function searchKeylessWeb(
  query: string,
  options: {
    freshness?: FreshnessWindow;
    health?: RungHealth;
    limit?: number;
  } = {}
): Promise<WebSearchResult[]> {
  const freshness = options.freshness ?? "any";
  const health = options.health ?? new RungHealth();
  const limit = options.limit ?? 12;

  for (const rung of RUNGS) {
    if (!health.usable(rung)) continue;
    let results: WebSearchResult[] = [];
    if (rung === "brave") {
      results = await searchBraveHtml(query, freshness, health);
    } else if (rung === "ddg") {
      results = await searchDuckDuckGoHtml(query, freshness, health);
    } else if (rung === "startpage") {
      results = await searchStartpageHtml(query, freshness, health);
    }
    if (results.length > 0) {
      return results.slice(0, limit);
    }
  }

  return [];
}

/**
 * Parses Glassdoor/Trustpilot/Indeed star ratings and review counts from snippet text or titles.
 */
export function extractRatingAndReviews(text: string): {
  rating: number | null;
  reviewsCount: number | null;
} {
  let rating: number | null = null;
  let reviewsCount: number | null = null;

  const ratingMatch =
    text.match(/(?:rating(?:\s+of)?:\s*|rated\s*|employee rating of\s*)?([1-5](?:\.[0-9])?)\s*(?:out of 5|\/5|\s*stars|\s*★)/i) ||
    text.match(/Rating:\s*([1-5]\.[0-9])/i) ||
    text.match(/\b([1-5]\.[0-9])\s*·/) ||
    text.match(/([1-5](?:\.[0-9])?)\s*out of 5/i) ||
    text.match(/([1-5])-star rating/i);

  if (ratingMatch && ratingMatch[1]) {
    const parsed = parseFloat(ratingMatch[1]);
    if (parsed >= 1.0 && parsed <= 5.0) {
      rating = Math.round(parsed * 10) / 10;
    }
  }

  const reviewMatch =
    text.match(/([0-9]+(?:,[0-9]+)?|\d+(?:\.\d+)?k)\s+(?:[a-zA-Z0-9&'.-]+\s+)?reviews/i) ||
    text.match(/([0-9]+(?:,[0-9]+)?)\s+people have written/i) ||
    text.match(/([0-9]+(?:,[0-9]+)?)\s+Reddit comments/i);

  if (reviewMatch && reviewMatch[1]) {
    const rawVal = reviewMatch[1].toLowerCase().replace(/,/g, "");
    if (rawVal.endsWith("k")) {
      reviewsCount = Math.round(parseFloat(rawVal.replace("k", "")) * 1000);
    } else {
      const parsed = parseInt(rawVal, 10);
      if (!Number.isNaN(parsed)) {
        reviewsCount = parsed;
      }
    }
  }

  return { rating, reviewsCount };
}
