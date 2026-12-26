/**
 * One place for every request Shortlisted sends to LinkedIn's public (signed-out) job pages.
 *
 * - Classifies each response (ok, throttled, blocked, login wall, suspiciously empty...) instead
 *   of trusting `res.ok`: LinkedIn often answers a block with HTTP 200 and a login page.
 * - Uses impit's Chrome impersonation only. If impit can't load, requests throw
 *   `ImpersonationUnavailableError` rather than going out as plain Node `fetch()`.
 * - `LinkedInRunGuard` is the patience and circuit breaker: throttles are waited out and the
 *   same request retried (1, 2, 4 min, then 10-min breaks, up to 45 min a run); hard blocks and
 *   the sign-in wall stop LinkedIn for the run at once.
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

/** Waits after a "slow down" answer, per request: 1 min, 2 min, 4 min, then 10-min breaks. */
export const THROTTLE_WAITS_MS = [60_000, 120_000, 240_000];
export const LONG_BREAK_MS = 10 * 60_000;
/** Total waiting one run may spend on LinkedIn throttles before it stops and pauses LinkedIn. */
export const RUN_WAIT_BUDGET_MS = 45 * 60_000;
/** Suspiciously empty answers in a row before we treat them like a "slow down". */
export const SOFT_EMPTY_LIMIT = 2;

export interface LinkedInStop {
  state: LinkedInBlockState;
  status: number | null;
  retryAfterMs: number | null;
}

export interface LinkedInRunGuardOptions {
  /** Total throttle waiting allowed this run. 0 = never wait (stop at the first throttle). Default 45 min. */
  waitBudgetMs?: number;
  /** Called before each wait (seconds, 1-based wait number for this request). */
  onCooldown?: (seconds: number, attempt: number) => void;
  /** Extra random wait added to each pause (default 2–8 s). */
  jitterMs?: () => number;
}

/**
 * Patience and circuit breaker for one run. Throttles (429, repeated empty answers) are waited
 * out and the same request is retried, until the run's waiting budget is spent. Hard blocks
 * (999 / 403 / CAPTCHA) and the sign-in wall stop at once. Once `stopped` is set, callers must
 * send no more LinkedIn requests this run.
 */
export class LinkedInRunGuard {
  stopped: LinkedInStop | null = null;
  /** Set after the first throttle: callers slow their pace for the rest of the run. */
  slowed = false;
  /** Throttle waiting spent so far this run. */
  waitedMs = 0;
  /** How many times this run waited for LinkedIn. */
  cooldowns = 0;
  readonly waitBudgetMs: number;
  private softEmptyStreak = 0;
  private readonly onCooldown?: (seconds: number, attempt: number) => void;
  private readonly jitterMs: () => number;

  constructor(options: LinkedInRunGuardOptions = {}) {
    this.waitBudgetMs = options.waitBudgetMs ?? RUN_WAIT_BUDGET_MS;
    this.onCooldown = options.onCooldown;
    this.jitterMs = options.jitterMs ?? (() => 2_000 + Math.random() * 6_000);
  }

  /**
   * What to do with one answer. "wait" comes with how long; the caller sleeps and retries the
   * same request. `attempt` is how many waits this request already had.
   */
  decide(
    result: LinkedInFetchResult,
    attempt: number
  ): { action: "continue" | "skip" | "stop" } | { action: "wait"; waitMs: number } {
    if (this.stopped) return { action: "stop" };
    switch (result.state) {
      case "ok":
      case "end_of_results":
      case "not_found":
        this.softEmptyStreak = 0;
        return { action: "continue" };
      case "error":
        return { action: "skip" };
      case "blocked":
      case "authwall":
        this.stopped = { state: result.state, status: result.status, retryAfterMs: result.retryAfterMs };
        return { action: "stop" };
      case "soft_empty":
        this.softEmptyStreak++;
        if (this.softEmptyStreak < SOFT_EMPTY_LIMIT) return { action: "skip" };
        return this.throttleWait(result, attempt);
      default:
        return this.throttleWait(result, attempt);
    }
  }

  private throttleWait(result: LinkedInFetchResult, attempt: number): { action: "stop" } | { action: "wait"; waitMs: number } {
    const step = attempt < THROTTLE_WAITS_MS.length ? THROTTLE_WAITS_MS[attempt] : LONG_BREAK_MS;
    const waitMs = Math.max(step, result.retryAfterMs ?? 0) + this.jitterMs();
    if (this.waitedMs + waitMs > this.waitBudgetMs) {
      const state: LinkedInBlockState = result.state === "soft_empty" ? "soft_empty" : "throttled";
      this.stopped = { state, status: result.status, retryAfterMs: result.retryAfterMs };
      return { action: "stop" };
    }
    this.slowed = true;
    this.waitedMs += waitMs;
    this.cooldowns++;
    this.onCooldown?.(Math.round(waitMs / 1000), attempt + 1);
    return { action: "wait", waitMs };
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitText(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s}s` : `${Math.round(s / 60)} min`;
}

/**
 * `linkedInFetch` behind the run guard: waits out throttles and retries the same request until
 * the run's waiting budget is spent. Returns the final response and what the caller should do.
 */
export async function guardedLinkedInFetch(
  url: string,
  kind: LinkedInRequestKind,
  guard: LinkedInRunGuard,
  options: LinkedInFetchOptions = {},
  wait: (ms: number) => Promise<unknown> = sleep
): Promise<{ result: LinkedInFetchResult | null; action: "continue" | "skip" | "stop" }> {
  if (guard.stopped) return { result: null, action: "stop" };

  for (let attempt = 0; ; attempt++) {
    const result = await linkedInFetch(url, kind, options);
    console.log(`[LinkedIn] ${kind} answer: ${result.state}${result.status !== null ? ` (HTTP ${result.status})` : ""}`);
    const decision = guard.decide(result, attempt);

    if (decision.action === "wait") {
      console.log(
        `[LinkedIn] LinkedIn asked us to slow down (${result.state}). Waiting ${waitText(decision.waitMs)} before retrying ` +
          `(wait ${attempt + 1} for this request; ${waitText(guard.waitedMs)} of ${waitText(guard.waitBudgetMs)} used this run)...`
      );
      await wait(decision.waitMs);
      continue;
    }

    if (decision.action === "stop") {
      const why =
        result.state === "throttled" || result.state === "soft_empty"
          ? `still throttled after waiting ${waitText(guard.waitedMs)} this run`
          : result.state;
      console.warn(
        `[LinkedIn] Stopping LinkedIn for this run: ${why}` +
          (result.status !== null ? ` (HTTP ${result.status})` : "") +
          (result.finalUrl && result.state === "authwall" ? ` at ${result.finalUrl}` : "")
      );
    } else if (decision.action === "skip" && result.state !== "error") {
      console.log(`[LinkedIn] Unexpected ${result.state} answer (HTTP ${result.status}); skipping this one.`);
    }
    return { result, action: decision.action };
  }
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
  options: { pausedBefore?: boolean; /** False when we stopped at the first "slow down". */ waited?: boolean; now?: Date; timeZone?: string } = {}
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
  if (options.waited === false) return `LinkedIn asked us to slow down, so we paused LinkedIn to keep your access safe.${when}`;
  return `LinkedIn kept asking us to slow down, even after we waited, so we paused LinkedIn to keep your access safe.${when}`;
}
