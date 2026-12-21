/**
 * One place for every request Shortlisted sends to LinkedIn's public (signed-out) job pages.
 *
 * - Classifies each response (ok, throttled, blocked, login wall, suspiciously empty...) instead
 *   of trusting `res.ok`: LinkedIn often answers a block with HTTP 200 and a login page.
 * - Uses impit's Chrome impersonation only. If impit can't load, requests throw
 *   `ImpersonationUnavailableError` rather than going out as plain Node `fetch()`.
 * - `LinkedInRunGuard` is the circuit breaker: the first real block stops LinkedIn for the run.
 */
import { BrowserHttpClient, createBrowserHttpClient, IMPIT_FIX_HINT } from "../impit-client";
import { PRESET_GEO_LOCATIONS, resolveGeoLocation } from "../setup/geoLocations";
import type { SourceBlockReason } from "./types";

export type LinkedInRequestKind = "search" | "detail" | "liveness";

export type LinkedInResponseState =
  /** Expected content is there. */
  | "ok"
  /** Search returned an empty fragment: no more results for this query. */
  | "end_of_results"
  /** HTTP 429. */
  | "throttled"
  /** HTTP 999 / 403 or a CAPTCHA page. */
  | "blocked"
  /** Redirected to, or served, a LinkedIn sign-in page. */
  | "authwall"
  /** HTTP 200 without the content we asked for. */
  | "soft_empty"
  /** HTTP 404 / 410. */
  | "not_found"
  /** Network failure or another HTTP error. */
  | "error";

/** States that mean LinkedIn is pushing back on this network. */
export type LinkedInBlockState = "throttled" | "blocked" | "authwall" | "soft_empty";

export function isBlockState(state: LinkedInResponseState): state is LinkedInBlockState {
  return state === "throttled" || state === "blocked" || state === "authwall" || state === "soft_empty";
}

const SEARCH_MARKER = /data-entity-urn="urn:li:jobPosting:\d+"/;
const DETAIL_MARKERS = ["show-more-less-html__markup", "top-card-layout", "description__text"];
const AUTHWALL_PATH = /^\/(authwall|uas\/login|login|signup|checkpoint)\b/i;
const AUTHWALL_BODY = [
  /<title>[^<]*(linkedin login|sign in \| linkedin|sign up \| linkedin|log in)[^<]*<\/title>/i,
  /<form[^>]+(authwall|login__form|join-form)/i,
  /id="session_key"/i,
];
const CHALLENGE_BODY = [/g-recaptcha/i, /captcha-internal/i, /<title>[^<]*security verification[^<]*<\/title>/i];

export interface ClassifyInput {
  status: number;
  /** Final URL after redirects. */
  url?: string | null;
  html: string;
  expect: LinkedInRequestKind;
}

/** Works out what a LinkedIn response really means. Pure; see linkedin-transport.test.ts. */
export function classifyLinkedInResponse({ status, url, html, expect }: ClassifyInput): LinkedInResponseState {
  if (status === 429) return "throttled";
  if (status === 999 || status === 403) return "blocked";
  if (url && isAuthwallUrl(url)) return "authwall";
  if (status === 404 || status === 410) return "not_found";
  if (status >= 300 && status < 400) return "authwall";
  if (status < 200 || status >= 300) return "error";

  const body = html || "";
  const hasExpected = expect === "search" ? SEARCH_MARKER.test(body) : DETAIL_MARKERS.some((m) => body.includes(m));
  if (hasExpected) return "ok";

  if (AUTHWALL_BODY.some((re) => re.test(body))) return "authwall";
  if (CHALLENGE_BODY.some((re) => re.test(body))) return "blocked";
  if (expect === "search" && !body.trim()) return "end_of_results";
  return "soft_empty";
}

function isAuthwallUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return /(^|\.)linkedin\.com$/i.test(u.hostname) && AUTHWALL_PATH.test(u.pathname);
  } catch {
    return false;
  }
}

/** `Retry-After` as milliseconds: either delay-seconds or an HTTP date (RFC 9110). */
export function parseRetryAfter(value: string | null | undefined, now: number = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - now);
}

const COUNTRY_LANGUAGE: Record<string, string> = {
  Singapore: "en-SG,en;q=0.9",
  Malaysia: "en-MY,en;q=0.9",
  India: "en-IN,en;q=0.9",
  "United Kingdom": "en-GB,en;q=0.9",
  Australia: "en-AU,en;q=0.9",
  Canada: "en-CA,en;q=0.9",
  "United Arab Emirates": "en-AE,en;q=0.9",
  "United States": "en-US,en;q=0.9",
};
const DEFAULT_ACCEPT_LANGUAGE = "en-US,en;q=0.9";

/** An `Accept-Language` that matches the country being searched, so headers look like a local visitor. */
export function acceptLanguageFor(location?: string | null, geoId?: string | number | null): string {
  if (!location) return DEFAULT_ACCEPT_LANGUAGE;
  const resolved = resolveGeoLocation(location, geoId);
  const preset = PRESET_GEO_LOCATIONS.find((p) => p.name === resolved.name || p.geo_id === resolved.geoId);
  return (preset && COUNTRY_LANGUAGE[preset.country]) || DEFAULT_ACCEPT_LANGUAGE;
}

let linkedinSession: BrowserHttpClient | null = null;

/** The one LinkedIn session per process (Chrome impersonation required). */
export function getLinkedInClient(): BrowserHttpClient {
  if (!linkedinSession) {
    linkedinSession = createBrowserHttpClient({
      label: "LinkedIn",
      requireImpersonation: true,
      onImpitReady: () => {
        console.log("[LinkedIn] Initialized persistent Impit Chrome session with native TLS/JA4 impersonation.");
      },
    });
  }
  return linkedinSession;
}

/** Test hook: swap the client (or reset with null). */
export function setLinkedInClientForTests(client: BrowserHttpClient | null): void {
  linkedinSession = client;
}

export interface LinkedInFetchResult {
  state: LinkedInResponseState;
  status: number | null;
  html: string;
  finalUrl: string | null;
  retryAfterMs: number | null;
  error?: string;
}

export interface LinkedInFetchOptions {
  timeoutMs?: number;
  acceptLanguage?: string;
}

const KIND_HEADERS: Record<LinkedInRequestKind, Record<string, string>> = {
  search: {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
    "Upgrade-Insecure-Requests": "1",
  },
  detail: {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  },
  liveness: {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  },
};

/**
 * Sends one GET to LinkedIn and classifies the answer. Network errors come back as
 * `state: "error"`; a missing impit throws `ImpersonationUnavailableError`.
 */
export async function linkedInFetch(
  url: string,
  kind: LinkedInRequestKind,
  options: LinkedInFetchOptions = {}
): Promise<LinkedInFetchResult> {
  const client = getLinkedInClient();
  let res;
  try {
    res = await client.fetch(url, {
      method: "GET",
      headers: { ...KIND_HEADERS[kind], "Accept-Language": options.acceptLanguage || DEFAULT_ACCEPT_LANGUAGE },
      timeout: options.timeoutMs,
    });
  } catch (err: any) {
    if (err?.name === "ImpersonationUnavailableError") throw err;
    return { state: "error", status: null, html: "", finalUrl: null, retryAfterMs: null, error: err?.message || String(err) };
  }

  let html = "";
  try {
    html = await res.text();
  } catch (err: any) {
    return {
      state: "error",
      status: res.status,
      html: "",
      finalUrl: res.url ?? null,
      retryAfterMs: null,
      error: err?.message || String(err),
    };
  }

  const finalUrl = res.url ?? null;
  return {
    state: classifyLinkedInResponse({ status: res.status, url: finalUrl, html, expect: kind }),
    status: res.status,
    html,
    finalUrl,
    retryAfterMs: parseRetryAfter(res.headers?.get("retry-after") ?? null),
  };
}

/** A 429 that asks for at most this long is worth one short wait and retry. */
export const SHORT_RETRY_AFTER_MAX_MS = 10_000;
/** Suspiciously empty answers in a row before we treat it as a block. */
export const SOFT_EMPTY_LIMIT = 2;

export interface LinkedInStop {
  state: LinkedInBlockState;
  status: number | null;
  retryAfterMs: number | null;
}

/**
 * Circuit breaker for one run. Feed it every response; once it trips, `stopped` is set
 * and callers must send no more LinkedIn requests this run.
 */
export class LinkedInRunGuard {
  stopped: LinkedInStop | null = null;
  private softEmptyStreak = 0;

  /** "continue": use the response. "skip": ignore this one item. "stop": LinkedIn is done for this run. */
  observe(result: LinkedInFetchResult): "continue" | "skip" | "stop" {
    if (this.stopped) return "stop";
    switch (result.state) {
      case "ok":
      case "end_of_results":
      case "not_found":
        this.softEmptyStreak = 0;
        return "continue";
      case "error":
        return "skip";
      case "soft_empty":
        this.softEmptyStreak++;
        if (this.softEmptyStreak < SOFT_EMPTY_LIMIT) return "skip";
        this.stopped = { state: "soft_empty", status: result.status, retryAfterMs: null };
        return "stop";
      default:
        this.stopped = { state: result.state as LinkedInBlockState, status: result.status, retryAfterMs: result.retryAfterMs };
        return "stop";
    }
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * `linkedInFetch` behind the run guard: waits and retries once if a 429 asks for ≤ 10 s,
 * otherwise trips the guard. Returns the response and what the caller should do with it.
 */
export async function guardedLinkedInFetch(
  url: string,
  kind: LinkedInRequestKind,
  guard: LinkedInRunGuard,
  options: LinkedInFetchOptions = {},
  wait: (ms: number) => Promise<unknown> = sleep
): Promise<{ result: LinkedInFetchResult | null; action: "continue" | "skip" | "stop" }> {
  if (guard.stopped) return { result: null, action: "stop" };
  let result = await linkedInFetch(url, kind, options);
  if (result.state === "throttled" && result.retryAfterMs !== null && result.retryAfterMs <= SHORT_RETRY_AFTER_MAX_MS) {
    console.log(`[LinkedIn] HTTP 429 with Retry-After ${Math.ceil(result.retryAfterMs / 1000)}s. Waiting once before retrying...`);
    await wait(result.retryAfterMs + 500);
    result = await linkedInFetch(url, kind, options);
  }
  const action = guard.observe(result);
  console.log(`[LinkedIn] ${kind} answer: ${result.state}${result.status !== null ? ` (HTTP ${result.status})` : ""}`);
  if (action === "stop") {
    console.warn(
      `[LinkedIn] Stopping LinkedIn for this run: ${result.state}` +
        (result.status !== null ? ` (HTTP ${result.status})` : "") +
        (result.finalUrl && result.state === "authwall" ? ` at ${result.finalUrl}` : "")
    );
  } else if (action === "skip" && result.state !== "error") {
    console.log(`[LinkedIn] Unexpected ${result.state} answer (HTTP ${result.status}); skipping this one.`);
  }
  return { result, action };
}

// ---- Plain-language explanations -------------------------------------------------------------

export function blockReasonFor(state: LinkedInBlockState): SourceBlockReason {
  if (state === "authwall") return "login_wall";
  if (state === "blocked") return "blocked";
  return "throttled";
}

/** "3:40 PM", "tomorrow at 3:40 PM" or "Friday at 3:40 PM" (with the zone name on cloud runs). */
export function formatResumeTime(until: Date, now: Date = new Date(), timeZone?: string): string {
  const showZone = Boolean(timeZone);
  const time = until.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    ...(showZone ? { timeZoneName: "short" as const } : {}),
  });
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  if (day(until) === day(now)) return time;
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (day(until) === day(tomorrow)) return `tomorrow at ${time}`;
  return `${until.toLocaleDateString("en-US", { weekday: "long", timeZone })} at ${time}`;
}

export function describeLinkedInBlock(
  reason: SourceBlockReason,
  until: Date | null,
  options: { pausedBefore?: boolean; now?: Date; timeZone?: string } = {}
): string {
  if (reason === "no_impersonation") {
    return `LinkedIn was skipped because a part of the app it needs couldn't load. ${IMPIT_FIX_HINT}`;
  }
  const when = until ? ` We'll try again after ${formatResumeTime(until, options.now, options.timeZone)}.` : "";
  if (options.pausedBefore) {
    return `LinkedIn is still paused after it asked us to slow down earlier.${when}`;
  }
  if (reason === "login_wall") return `LinkedIn started asking us to sign in, so we paused LinkedIn to keep your access safe.${when}`;
  if (reason === "blocked") return `LinkedIn is blocking requests from this network for now, so we paused LinkedIn.${when}`;
  return `LinkedIn asked us to slow down, so we paused LinkedIn to keep your access safe.${when}`;
}
