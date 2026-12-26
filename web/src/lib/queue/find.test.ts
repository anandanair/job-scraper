import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserHttpClient } from "@/lib/impit-client";
import { loadTermRuns } from "@/lib/plan/term-runs";
import { sanitizePlan } from "@/lib/plan/validate";
import { runLinkedInGlobalFunnel } from "@/lib/scraper/linkedin";
import { withLinkedInPause } from "@/lib/scraper/linkedin-pause";
import { setLinkedInClientForTests } from "@/lib/scraper/linkedin-transport";
import { DEFAULT_CAREERS_FUTURE_CONFIG, DEFAULT_LINKEDIN_CONFIG, getExistingJobsCache } from "@/lib/scraper/supabase-utils";
import { SightingRecorder } from "@/lib/sightings/recorder";
import { certainNo } from "./certain-no";
import { findCareersFuture, findCompanyPages, findLinkedIn, findRemoteOk, remoteOkLists } from "./find";
import { openTestDb } from "./test-db";

let db: PGlite;
let supabase: SupabaseClient;

const plan = sanitizePlan({
  directions: [
    { id: "ward", name: "Ward nurse", terms: ["ward nurse", "staff nurse"], remoteTags: ["medical", "health"] },
    { id: "clinic", name: "Clinic", priority: "fine", terms: ["clinic nurse"], remoteTags: ["clinic"] },
  ],
  locations: [{ name: "Singapore", workModes: ["onsite"] }],
  jobTypes: ["full_time"],
  blockedCompanies: ["Acme Pte Ltd"],
  avoidSkills: ["Java"],
  companies: ["bigco", "nobody"],
});

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);

beforeEach(async () => {
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  // Pauses between requests take no time here.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => setImmediate(fn)) as unknown as typeof setTimeout);
  await db.exec("DELETE FROM job_queue; DELETE FROM jobs; DELETE FROM search_term_runs; DELETE FROM scraper_cooldowns;");
  await getExistingJobsCache(supabase, 1000, true);
});
afterEach(() => {
  setLinkedInClientForTests(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => db.close());

const rows = async () =>
  (await db.query<{ listing_id: string; source: string; search_words: string[]; direction: string | null; has_text: boolean }>(
    "SELECT listing_id, source, search_words, direction, post IS NOT NULL AS has_text FROM job_queue ORDER BY listing_id"
  )).rows;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("certain no's", () => {
  const no = (title: string, company: string | null = "City Hospital") => certainNo(plan, { title, company })?.reason ?? null;

  it("are only what the user ruled out", () => {
    expect(no("Nurse", "ACME Healthcare")).toBe("blocked_company");
    expect(no("Java Developer")).toBe("dealbreaker");
    expect(no("Nursing Internship")).toBe("seniority");
  });

  it("never include a title that is only unclear", () => {
    for (const title of ["Registered Nurse", "VP, Clinical Systems", "Director of Nursing", "JavaScript Developer", "International Nurse Lead", "Trainee Nurse"]) {
      expect(no(title), title).toBeNull();
    }
    expect(no("Nurse", "Acmeda")).toBeNull();
    expect(no("Nurse", null)).toBeNull();
  });

  it("follow the plan's search words and job types", () => {
    const changed = { ...plan, jobTypes: [], directions: [{ ...plan.directions[0], terms: ["Java nurse"] }] };
    expect(certainNo(changed, { title: "Java Nursing Intern", company: null })).toBeNull();
  });
});

describe("LinkedIn", () => {
  const card = (id: string) => `<li><div data-entity-urn="urn:li:jobPosting:${id}">
    <h3 class="base-search-card__title">Nurse ${id}</h3><h4 class="base-search-card__subtitle">City Hospital</h4>
    <span class="job-search-card__location">Singapore</span><time datetime="2026-12-25">x</time></div></li>`;
  const page = (from: number, count = 10) => Array.from({ length: count }, (_, i) => card(String(from + i))).join("");

  /** Answers searches by word and start; a number is an HTTP status. */
  function linkedIn(answer: (word: string, start: number) => string | number): string[] {
    const calls: string[] = [];
    setLinkedInClientForTests({
      fetch: async (url: string) => {
        const u = new URL(url);
        const word = u.searchParams.get("keywords") ?? "";
        const start = Number(u.searchParams.get("start"));
        calls.push(`${word} ${start}`);
        const a = answer(word, start);
        const status = typeof a === "number" ? a : 200;
        const body = typeof a === "string" ? a : "";
        return { status, url, headers: new Headers(), text: async () => body, json: async () => JSON.parse(body) };
      },
    } as unknown as BrowserHttpClient);
    return calls;
  }
  const find = (words: string[], recorder?: SightingRecorder) =>
    withLinkedInPause(supabase, undefined, (guard) =>
      findLinkedIn({ supabase, plan, recorder }, words, { config: DEFAULT_LINKEDIN_CONFIG, lookbacks: {}, guard })
    );

  it("reads up to 3 pages a word, and stops at a page with nothing new", async () => {
    const calls = linkedIn((word, start) => page(word === "ward nurse" ? 1000 + start : 1000));
    const { value } = await find(["ward nurse", "staff nurse"]);
    expect(calls).toEqual(["ward nurse 0", "ward nurse 10", "ward nurse 20", "staff nurse 0"]);
    expect(value).toMatchObject({ shown: 40, added: 30, inQueue: 10, finished: ["ward nurse", "staff nurse"], unfinished: [] });
    const [first] = await rows();
    expect(first).toMatchObject({ listing_id: "1000", search_words: ["ward nurse", "staff nurse"], direction: "ward", has_text: false });
    expect([...(await loadTermRuns(supabase, "linkedin"))!.keys()].sort()).toEqual(["staff nurse", "ward nurse"]);
  });

  it("keeps what it found when LinkedIn blocks it, and pauses for the old search too", async () => {
    const calls = linkedIn((_, start) => (start === 0 ? page(1000) : 999));
    const { value, blocked } = await find(["ward nurse", "staff nurse"]);
    expect(blocked).toMatchObject({ reason: "blocked", pausedBefore: false });
    expect(value).toMatchObject({ added: 10, finished: [], unfinished: ["ward nurse", "staff nurse"] });
    expect(await rows()).toHaveLength(10);
    expect((await loadTermRuns(supabase, "linkedin"))!.size).toBe(0);

    calls.length = 0;
    expect((await find(["ward nurse"])).blocked?.pausedBefore).toBe(true);
    const old = await runLinkedInGlobalFunnel({
      queries: ["ward nurse"], location: "Singapore", supabase, config: DEFAULT_LINKEDIN_CONFIG, dailyCap: 5, remainingQuota: 5, useLlmTriage: false,
    });
    expect(old.blocked?.pausedBefore).toBe(true);
    expect(old.searchedTerms).toBeUndefined();
    expect(calls).toEqual([]);
  });

  it("pauses the same way when the old search is blocked, and a clean run resets it", async () => {
    linkedIn(() => 999);
    const old = await runLinkedInGlobalFunnel({
      queries: ["ward nurse"], location: "Singapore", supabase, config: DEFAULT_LINKEDIN_CONFIG, dailyCap: 5, remainingQuota: 5, useLlmTriage: false,
    });
    expect(old.blocked).toMatchObject({ reason: "blocked", pausedBefore: false });
    const strikes = async () => (await db.query<{ strikes: number }>("SELECT strikes FROM scraper_cooldowns")).rows[0].strikes;
    expect(await strikes()).toBe(1);
    await db.exec("UPDATE scraper_cooldowns SET cooldown_until = now() - interval '1 minute'");
    linkedIn(() => page(1000));
    expect((await find(["ward nurse"])).blocked).toBeNull();
    expect(await strikes()).toBe(0);
  });

  it("brings a word up again when its search failed", async () => {
    linkedIn((word) => (word === "ward nurse" ? 500 : page(2000)));
    const { value } = await find(["ward nurse", "staff nurse"]);
    expect(value).toMatchObject({ finished: ["staff nurse"], unfinished: ["ward nurse"] });
  });

  it("leaves out saved jobs and certain no's, and tells the report", async () => {
    await db.exec("INSERT INTO jobs (job_id, company, job_title) VALUES ('1000', 'City Hospital', 'Nurse 1000')");
    await getExistingJobsCache(supabase, 1000, true);
    linkedIn((_, start) => (start === 0 ? card("1000") + card("1001").replace("City Hospital", "Acme") + card("1002") : ""));
    const recorder = new SightingRecorder("fp");
    const { value } = await find(["ward nurse"], recorder);
    expect(value).toMatchObject({ alreadySaved: 1, certainNo: 1, added: 1 });
    expect(recorder.all().map((e) => [e.listingId, e.stage, e.skipReason])).toEqual([["1000", "known", null], ["1001", "skipped", "blocked_company"]]);
  });
});

describe("MyCareersFuture", () => {
  /** Endless pages of 100 jobs. */
  function careersFuture(jobId: (word: string, page: number, i: number) => string, failAt?: number): string[] {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.includes("suggestions")) return json({ skills: [] });
      const n = Number(new URL(url).searchParams.get("page"));
      const word = JSON.parse(String(init.body)).search;
      calls.push(`${word} ${n}`);
      if (n === failAt) return json({}, 500);
      return json({
        total: 5000,
        results: Array.from({ length: 100 }, (_, i) => {
          const id = jobId(word, n, i);
          return { uuid: id, title: `Nurse ${id}`, postedCompany: { name: "City Hospital" }, metadata: { newPostingDate: "2026-12-25" } };
        }),
        _links: { next: { href: `https://api.mycareersfuture.gov.sg/v2/search?limit=100&page=${n + 1}` } },
      });
    });
    return calls;
  }
  const find = (words: string[]) => findCareersFuture({ supabase, plan }, words, DEFAULT_CAREERS_FUTURE_CONFIG);

  it("reads the newest 200 at most, and one page when nothing is new", async () => {
    const calls = careersFuture((_, page, i) => `cf-${page}-${i}`);
    expect(await find(["ward nurse", "clinic nurse"])).toMatchObject({ added: 200, inQueue: 100, finished: ["ward nurse", "clinic nurse"] });
    expect(calls).toEqual(["ward nurse 0", "ward nurse 1", "clinic nurse 0"]);
  });

  it("keeps the first page when the second fails", async () => {
    careersFuture((_, page, i) => `cf-${page}-${i}`, 1);
    expect(await find(["ward nurse"])).toMatchObject({ added: 100, finished: [], unfinished: ["ward nurse"] });
    expect((await loadTermRuns(supabase, "careers_future"))!.size).toBe(0);
  });
});

it("RemoteOK: reads the newest jobs and the plan's tags, with their text", async () => {
  const lists: Record<string, unknown[]> = {
    "": [{ legal: "notice" }, { id: 1, position: "Registered Nurse", company: "A", description: "<p>Ward work</p>", date: new Date().toISOString() }],
    medical: [{ id: 1, position: "Registered Nurse", company: "A" }, { id: 2, position: "Old job", company: "B", date: "2026-01-01T00:00:00Z" }],
    health: [{ id: 3, position: "Care Lead", company: "C" }],
  };
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const tag = new URL(url).searchParams.get("tag") ?? "";
    calls.push(tag);
    return lists[tag] ? json(lists[tag]) : json({}, 429);
  });
  const result = await findRemoteOk({ supabase, plan }, [...remoteOkLists(plan).keys()]);
  expect(calls).toEqual(["", "medical", "clinic", "health"]);
  expect(result).toMatchObject({ added: 2, inQueue: 1, finished: ["newest", "medical", "health"], unfinished: ["clinic"] });
  expect(await rows()).toMatchObject([
    { listing_id: "remoteok_1", search_words: ["medical"], direction: "ward", has_text: true },
    { listing_id: "remoteok_3", search_words: ["health"], direction: "ward", has_text: true },
  ]);
});

it("company pages: queues every job without its text", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("lever") && url.includes("bigco")
      ? json(Array.from({ length: 450 }, (_, i) => ({ id: `x${i}`, text: `Office Cook ${i}`, categories: { location: "Leeds" }, description: "<p>Long</p>" })))
      : json({}, 404)
  );
  expect(await findCompanyPages({ supabase, plan }, plan.companies)).toMatchObject({ added: 450, finished: ["bigco"], unfinished: ["nobody"] });
  const stored = await rows();
  expect(stored).toHaveLength(450);
  expect(stored[0]).toMatchObject({ listing_id: "lever_bigco_x0", source: "lever", search_words: [], has_text: false });
});
