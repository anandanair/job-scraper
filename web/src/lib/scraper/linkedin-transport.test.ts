import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LinkedInRunGuard,
  SOFT_EMPTY_LIMIT,
  acceptLanguageFor,
  classifyLinkedInResponse,
  describeLinkedInBlock,
  formatResumeTime,
  guardedLinkedInFetch,
  linkedInFetch,
  parseRetryAfter,
  setLinkedInClientForTests,
  type LinkedInFetchResult,
} from "./linkedin-transport";
import { ImpersonationUnavailableError, type BrowserHttpClient } from "../impit-client";

const CARD_FRAGMENT = `
<li>
  <div class="base-card relative w-full" data-entity-urn="urn:li:jobPosting:4123456789">
    <a class="base-card__full-link" href="https://sg.linkedin.com/jobs/view/software-engineer-at-acme-4123456789?position=1&amp;trackingId=x"></a>
    <h3 class="base-search-card__title">Software Engineer</h3>
    <h4 class="base-search-card__subtitle">Acme</h4>
    <span class="job-search-card__location">Singapore</span>
    <time class="job-search-card__listdate" datetime="2026-12-20">1 day ago</time>
  </div>
</li>`;

const DETAIL_FRAGMENT = `
<section class="top-card-layout"><h2 class="topcard__title">Software Engineer</h2></section>
<div class="show-more-less-html__markup">Build things.</div>`;

const LOGIN_PAGE = `<!DOCTYPE html><html><head><title>LinkedIn Login, Sign in | LinkedIn</title></head>
<body><form class="login__form"><input id="session_key"/></form></body></html>`;

const CAPTCHA_PAGE = `<html><head><title>Security Verification | LinkedIn</title></head><body><div class="g-recaptcha"></div></body></html>`;

describe("classifyLinkedInResponse", () => {
  it("accepts real search cards and detail pages", () => {
    expect(classifyLinkedInResponse({ status: 200, html: CARD_FRAGMENT, expect: "search" })).toBe("ok");
    expect(classifyLinkedInResponse({ status: 200, html: DETAIL_FRAGMENT, expect: "detail" })).toBe("ok");
    expect(classifyLinkedInResponse({ status: 200, html: DETAIL_FRAGMENT, expect: "liveness" })).toBe("ok");
  });

  it("maps rate limits and hard blocks", () => {
    expect(classifyLinkedInResponse({ status: 429, html: "", expect: "search" })).toBe("throttled");
    expect(classifyLinkedInResponse({ status: 999, html: "", expect: "search" })).toBe("blocked");
    expect(classifyLinkedInResponse({ status: 403, html: "", expect: "detail" })).toBe("blocked");
    expect(classifyLinkedInResponse({ status: 200, html: CAPTCHA_PAGE, expect: "detail" })).toBe("blocked");
  });

  it("spots the sign-in wall by redirect URL or by page content", () => {
    expect(
      classifyLinkedInResponse({
        status: 200,
        url: "https://www.linkedin.com/authwall?trk=gf&sessionRedirect=x",
        html: "<html></html>",
        expect: "search",
      })
    ).toBe("authwall");
    expect(
      classifyLinkedInResponse({ status: 200, url: "https://www.linkedin.com/checkpoint/challenge/abc", html: "", expect: "detail" })
    ).toBe("authwall");
    expect(classifyLinkedInResponse({ status: 200, html: LOGIN_PAGE, expect: "search" })).toBe("authwall");
  });

  it("doesn't call a real page a sign-in wall because it links to sign in", () => {
    const withSignInLink = `${DETAIL_FRAGMENT}<a href="https://www.linkedin.com/login">Sign in</a><title>Log in</title>`;
    expect(classifyLinkedInResponse({ status: 200, html: withSignInLink, expect: "detail" })).toBe("ok");
  });

  it("treats an empty search fragment as the end of results, other empty answers as suspicious", () => {
    expect(classifyLinkedInResponse({ status: 200, html: "", expect: "search" })).toBe("end_of_results");
    expect(classifyLinkedInResponse({ status: 200, html: "   \n", expect: "search" })).toBe("end_of_results");
    expect(classifyLinkedInResponse({ status: 200, html: "<html><body>Hmm</body></html>", expect: "search" })).toBe("soft_empty");
    expect(classifyLinkedInResponse({ status: 200, html: "", expect: "detail" })).toBe("soft_empty");
  });

  it("reports removed jobs and other errors", () => {
    expect(classifyLinkedInResponse({ status: 404, html: "", expect: "liveness" })).toBe("not_found");
    expect(classifyLinkedInResponse({ status: 410, html: "", expect: "liveness" })).toBe("not_found");
    expect(classifyLinkedInResponse({ status: 500, html: "", expect: "search" })).toBe("error");
  });
});

describe("parseRetryAfter", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");
  it("reads seconds and HTTP dates", () => {
    expect(parseRetryAfter("7", now)).toBe(7000);
    expect(parseRetryAfter("Mon, 21 Dec 2026 10:02:00 GMT", now)).toBe(120_000);
    expect(parseRetryAfter("Mon, 21 Dec 2026 09:00:00 GMT", now)).toBe(0);
  });
  it("ignores missing or unreadable values", () => {
    expect(parseRetryAfter(null, now)).toBeNull();
    expect(parseRetryAfter("soon", now)).toBeNull();
  });
});

describe("acceptLanguageFor", () => {
  it("matches the searched country and falls back to US English", () => {
    expect(acceptLanguageFor("Singapore")).toBe("en-SG,en;q=0.9");
    expect(acceptLanguageFor("London, UK")).toBe("en-GB,en;q=0.9");
    expect(acceptLanguageFor(null)).toBe("en-US,en;q=0.9");
  });
});

const res = (state: LinkedInFetchResult["state"], status: number | null = 200): LinkedInFetchResult => ({
  state,
  status,
  html: "",
  finalUrl: null,
  retryAfterMs: null,
});

describe("LinkedInRunGuard", () => {
  it("stops at the first rate limit, block or sign-in wall", () => {
    for (const state of ["throttled", "blocked", "authwall"] as const) {
      const guard = new LinkedInRunGuard();
      expect(guard.observe(res("ok"))).toBe("continue");
      expect(guard.observe(res(state, 429))).toBe("stop");
      expect(guard.stopped?.state).toBe(state);
      expect(guard.observe(res("ok"))).toBe("stop");
    }
  });

  it("skips one odd empty answer but stops on repeated ones", () => {
    const guard = new LinkedInRunGuard();
    expect(guard.observe(res("soft_empty"))).toBe("skip");
    expect(guard.observe(res("ok"))).toBe("continue");
    for (let i = 1; i < SOFT_EMPTY_LIMIT; i++) expect(guard.observe(res("soft_empty"))).toBe("skip");
    expect(guard.observe(res("soft_empty"))).toBe("stop");
    expect(guard.stopped?.state).toBe("soft_empty");
  });

  it("skips network errors without stopping", () => {
    const guard = new LinkedInRunGuard();
    expect(guard.observe(res("error", null))).toBe("skip");
    expect(guard.stopped).toBeNull();
  });
});

function fakeClient(responses: Array<{ status: number; body?: string; url?: string; retryAfter?: string }>) {
  const calls: string[] = [];
  const client: BrowserHttpClient = {
    async fetch(url) {
      calls.push(url);
      const r = responses.shift();
      if (!r) throw new Error("no more responses");
      return {
        status: r.status,
        ok: r.status >= 200 && r.status < 300,
        url: r.url ?? url,
        headers: { get: (name: string) => (name.toLowerCase() === "retry-after" ? (r.retryAfter ?? null) : null) },
        text: async () => r.body ?? "",
        json: async () => JSON.parse(r.body ?? "null"),
      };
    },
  };
  return { client, calls };
}

describe("guardedLinkedInFetch", () => {
  afterEach(() => setLinkedInClientForTests(null));
  const noWait = vi.fn(async () => {});

  it("waits and retries once when a 429 asks for a few seconds", async () => {
    const { client, calls } = fakeClient([{ status: 429, retryAfter: "3" }, { status: 200, body: CARD_FRAGMENT }]);
    setLinkedInClientForTests(client);
    const guard = new LinkedInRunGuard();
    const { action, result } = await guardedLinkedInFetch("https://x/search", "search", guard, {}, noWait);
    expect(action).toBe("continue");
    expect(result?.state).toBe("ok");
    expect(calls).toHaveLength(2);
    expect(noWait).toHaveBeenCalledWith(3500);
  });

  it("stops without retrying when a 429 asks for longer (or says nothing)", async () => {
    const { client, calls } = fakeClient([{ status: 429, retryAfter: "120" }]);
    setLinkedInClientForTests(client);
    const guard = new LinkedInRunGuard();
    const { action } = await guardedLinkedInFetch("https://x/search", "search", guard, {}, noWait);
    expect(action).toBe("stop");
    expect(calls).toHaveLength(1);
    expect(guard.stopped).toEqual({ state: "throttled", status: 429, retryAfterMs: 120_000 });
    // Nothing more is sent once stopped
    expect((await guardedLinkedInFetch("https://x/next", "search", guard, {}, noWait)).action).toBe("stop");
    expect(calls).toHaveLength(1);
  });

  it("passes through a missing impit as an error, not a network failure", async () => {
    setLinkedInClientForTests({
      fetch: async () => {
        throw new ImpersonationUnavailableError("blocked by antivirus");
      },
    });
    await expect(linkedInFetch("https://x", "search")).rejects.toBeInstanceOf(ImpersonationUnavailableError);
  });

  it("turns network failures into an error state", async () => {
    setLinkedInClientForTests({
      fetch: async () => {
        throw new Error("ECONNRESET");
      },
    });
    const r = await linkedInFetch("https://x", "detail");
    expect(r.state).toBe("error");
    expect(r.error).toBe("ECONNRESET");
  });
});

describe("plain-language messages", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  it("formats when LinkedIn will be tried again", () => {
    expect(formatResumeTime(new Date("2026-12-21T15:40:00Z"), now, "UTC")).toBe("3:40 PM UTC");
    expect(formatResumeTime(new Date("2026-12-22T09:05:00Z"), now, "UTC")).toBe("tomorrow at 9:05 AM UTC");
    expect(formatResumeTime(new Date("2026-12-25T09:05:00Z"), now, "UTC")).toBe("Friday at 9:05 AM UTC");
  });

  it("explains each kind of stop", () => {
    const until = new Date("2026-12-21T11:00:00Z");
    const opts = { now, timeZone: "UTC" };
    expect(describeLinkedInBlock("throttled", until, opts)).toBe(
      "LinkedIn asked us to slow down, so we paused LinkedIn to keep your access safe. We'll try again after 11:00 AM UTC."
    );
    expect(describeLinkedInBlock("login_wall", until, opts)).toMatch(/asking us to sign in/);
    expect(describeLinkedInBlock("blocked", until, opts)).toMatch(/blocking requests from this network/);
    expect(describeLinkedInBlock("throttled", until, { ...opts, pausedBefore: true })).toMatch(/still paused/);
    expect(describeLinkedInBlock("no_impersonation", null)).toMatch(/couldn't load/);
  });
});
