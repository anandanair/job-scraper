import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserHttpClient } from "@/lib/impit-client";
import { activatePlan } from "@/lib/plan/store";
import type { SearchPlan } from "@/lib/plan/types";
import { sanitizePlan } from "@/lib/plan/validate";
import { setLinkedInClientForTests } from "@/lib/scraper/linkedin-transport";
import { getExistingJobsCache } from "@/lib/scraper/supabase-utils";
import { SorterError, type Sorter, type SorterAnswers, type SorterQuestions } from "@/lib/sorter";
import { companyPageId } from "./read";
import { NO_PLACE } from "./sort";
import { openTestDb } from "./test-db";
import type { QueueRow } from "./types";
import type { VisitProgress } from "./progress";
import { didNothing, runVisit, SLOWED_DOWN, type VisitOptions } from "./visit";

let db: PGlite;
let supabase: SupabaseClient;

const makePlan = (more: Record<string, unknown> = {}): SearchPlan =>
  sanitizePlan({
    directions: [
      { id: "ward", name: "Ward nurse", terms: ["w1", "w2", "w3", "w4", "w5", "w6"], remoteTags: ["medical"] },
      { id: "clinic", name: "Clinic", priority: "fine", terms: ["c1", "c2", "c3", "c4"], remoteTags: [] },
    ],
    locations: [{ name: "Leeds, United Kingdom", workModes: ["onsite"] }],
    jobTypes: ["full_time"],
    dealbreakers: ["Needs a car"],
    companies: ["bigco"],
    sources: ["linkedin", "careers_future", "remote_ok", "ats"].map((id) => ({ id, enabled: id === "linkedin" })),
    ...more,
  });
const onlySites = (...on: string[]) => ({ sources: ["linkedin", "careers_future", "remote_ok", "ats"].map((id) => ({ id, enabled: on.includes(id) })) });

// ---- The sites ----

const LONG = "Care for patients on the ward, together with a small team of nurses and doctors. ".repeat(3);
let searches: string[];
let opened: string[];
/** What LinkedIn answers instead of a page: an HTTP status, or a text for the job's page. */
let linkedInAnswer: (kind: "search" | "detail", key: string) => number | string | null;
let web: (url: string) => unknown;

const card = (id: string, title: string) => `<li><div data-entity-urn="urn:li:jobPosting:${id}">
  <h3 class="base-search-card__title">${title}</h3><h4 class="base-search-card__subtitle">Clinic ${id}</h4>
  <span class="job-search-card__location">Leeds</span></div></li>`;

const linkedIn = {
  fetch: async (url: string) => {
    const u = new URL(url);
    const isSearch = u.searchParams.has("start");
    const key = isSearch ? u.searchParams.get("keywords")! : u.pathname.split("/").at(-1)!;
    const start = Number(u.searchParams.get("start"));
    (isSearch ? searches : opened).push(isSearch ? `${key} ${start}` : key);
    const other = linkedInAnswer(isSearch ? "search" : "detail", key);
    const code = [...key].reduce((n, c) => n * 7 + c.charCodeAt(0), 0);
    const body = isSearch
      ? Array.from({ length: 10 }, (_, i) => card(String(code * 1000 + start + i), `Nurse ${key} ${start + i}`)).join("")
      : `<h1 class="top-card-layout__title">Nurse</h1><div class="show-more-less-html__markup"><p>${typeof other === "string" ? other : LONG}</p></div>`;
    const status = typeof other === "number" ? other : 200;
    return { status, url, headers: new Headers(), text: async () => (status === 200 ? body : ""), json: async () => ({}) };
  },
} as unknown as BrowserHttpClient;

// ---- The sorter ----

const answersFor = (questions: SorterQuestions, value: number): SorterAnswers =>
  Object.fromEntries(
    Object.entries(questions).map(([key, q]) => [
      key,
      q.kind === "scale" ? { kind: "scale", value } : q.kind === "choice" ? { kind: "choice", choice: Object.keys(q.options).at(-1)!, odds: {} } : { kind: "yesno", yes: value },
    ])
  );

/** Posts are a clear no, unless a test says otherwise, so the daily goal isn't reached. */
function fakeSorter(more: { title?: (title: string) => number; place?: (place: string) => number; fit?: number; stopAfter?: number } = {}) {
  const log = { titles: [] as string[], places: [] as string[], posts: 0 };
  const sorter: Sorter = {
    id: "google",
    sortTitles: async (_, cards) => {
      log.titles.push(...cards.map((c) => c.title));
      return { done: new Map(cards.map((c) => [c.id, (more.title ?? (() => 0.8))(c.title)])), failed: new Map(), stopped: null };
    },
    sortPlaces: async (where, cards) => {
      log.places.push(where, ...cards.map((c) => c.place));
      return { done: new Map(cards.map((c) => [c.id, (more.place ?? (() => 1))(c.place)])), failed: new Map(), stopped: null };
    },
    checkPosts: async (_, posts, questions) => {
      if (log.posts >= (more.stopAfter ?? Infinity)) {
        return { done: new Map(), failed: new Map(), stopped: new SorterError("daily_limit", "used up", new Date(Date.now() + 86_400_000)) };
      }
      log.posts += posts.length;
      return { done: new Map(posts.map((p) => [p.id, answersFor(questions, more.fit ?? 0)])), failed: new Map(), stopped: null };
    },
  };
  return { log, makeSorter: () => sorter };
}

// ---- Time: hours of today and the days after, in UTC. Search words are noted with the real time. ----

const midnight = Math.floor(Date.now() / 86_400_000) * 86_400_000;
const at = (hour: number, day = 0) => () => new Date(midnight + day * 86_400_000 + hour * 3_600_000 + 60_000);
const visit = (hour: number, options: VisitOptions = {}, day = 0) =>
  runVisit(supabase, { now: at(hour, day), random: () => 0.99, makeSorter: fakeSorter().makeSorter, ...options });

const rows = async (where = "true") => (await db.query<QueueRow>(`SELECT * FROM job_queue WHERE ${where} ORDER BY listing_id`)).rows;

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);

beforeEach(async () => {
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => setImmediate(fn)) as unknown as typeof setTimeout);
  [searches, opened, linkedInAnswer, web] = [[], [], () => null, () => null];
  setLinkedInClientForTests(linkedIn);
  vi.stubGlobal("fetch", async (url: string) => {
    const body = web(String(url));
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  });
  await db.exec(`
    DELETE FROM job_queue; DELETE FROM jobs; DELETE FROM search_plans; DELETE FROM search_term_runs; DELETE FROM scraper_cooldowns; DELETE FROM app_settings;
    INSERT INTO app_settings (id, schedule_timezone) VALUES ('00000000-0000-0000-0000-000000000001', 'UTC');
  `);
  await getExistingJobsCache(supabase, 1000, true);
  await activatePlan(supabase, makePlan(), "setup");
});
afterEach(() => {
  setLinkedInClientForTests(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => db.close());

describe("a day of visits", () => {
  it("keeps to the day's limits, spread over the day", async () => {
    const perVisit: number[] = [];
    for (let hour = 0; hour < 24; hour++) {
      const before = opened.length;
      await visit(hour);
      perVisit.push(opened.length - before);
    }
    expect(opened).toHaveLength(40);
    expect(new Set(opened).size).toBe(40);
    expect(Math.max(...perVisit)).toBe(5);
    const words = new Set(searches.map((s) => s.split(" ")[0]));
    expect(words.size).toBe(8);
    expect(searches).toHaveLength(8 * 3);

    // 3 to 1 between the main goal and the one that is fine for now, once both have jobs.
    const taken = await rows("read_at IS NOT NULL");
    expect(taken.filter((r) => r.direction === "clinic").length).toBeGreaterThanOrEqual(8);
    expect(taken.every((r) => r.status === "no" && r.answers && r.plan_version === 1)).toBe(true);
  }, 60_000);

  it("does more when the computer was off, and 'now' doesn't go past the limit", async () => {
    await visit(20);
    expect([opened.length, new Set(searches.map((s) => s.split(" ")[0])).size]).toEqual([10, 4]);
    for (let i = 0; i < 5; i++) await visit(20, { hurry: true });
    expect(opened).toHaveLength(40);
  }, 60_000);

  it("only opens strong titles after the goal", async () => {
    await db.exec(`INSERT INTO job_queue (source, listing_id, title, status, claimed_at)
      SELECT 'linkedin', 'good-' || i, 'Nurse', 'good', '${at(1)().toISOString()}' FROM generate_series(1, 30) i`);
    const strong = "Nurse w1 7";
    await visit(20, { makeSorter: fakeSorter({ title: (t) => (t === strong ? 0.9 : 0.6) }).makeSorter });
    expect((await rows("status = 'no'")).map((r) => r.title)).toEqual([strong]);
  });
});

describe("when something goes wrong", () => {
  it("LinkedIn blocks: the visit stops there, and tomorrow's limit is halved", async () => {
    linkedInAnswer = (kind) => (kind === "detail" && opened.length > 3 ? 999 : null);
    const { reads, problems } = await visit(20);
    expect(reads.linkedin).toMatchObject({ opened: 4, no: 3, putBack: 1 });
    expect(problems).toHaveLength(1);
    expect(await rows("status = 'reading'")).toEqual([]);

    const before = [opened.length, searches.length];
    await visit(21);
    expect([opened.length, searches.length]).toEqual(before); // paused

    await db.exec("UPDATE scraper_cooldowns SET cooldown_until = NULL");
    linkedInAnswer = () => null;
    for (let i = 0; i < 4; i++) await visit(20, { hurry: true }, 1);
    expect(opened.length - before[0]).toBe(20);
  }, 60_000);

  it("LinkedIn says to slow down once: this visit leaves it alone, the next one goes on", async () => {
    let throttled = 0;
    linkedInAnswer = (kind) => (kind === "search" && throttled++ === 0 ? 429 : null);
    const { problems, progress } = await visit(20);
    expect(new Set(searches.map((s) => s.split(" ")[0])).size).toBe(1);
    expect(opened).toHaveLength(0);
    expect(problems).toEqual([SLOWED_DOWN]);
    expect(progress.sites[0]).toMatchObject({ state: "done", error: SLOWED_DOWN });
    await visit(21);
    expect(opened).toHaveLength(10);
  });

  it("the sorter stops: jobs wait with their text, and it isn't asked again until its limit resets", async () => {
    const down = fakeSorter({ stopAfter: 2 });
    const { reads, problems } = await visit(20, down);
    expect(reads.linkedin).toMatchObject({ opened: 3, no: 2, putBack: 1 });
    expect(problems[0]).toContain("used up");
    expect(await rows("post IS NOT NULL AND status = 'waiting'")).toHaveLength(1);

    const next = fakeSorter();
    await visit(21, next);
    expect(next.log.titles).toEqual([]);
    expect(opened).toHaveLength(3);

    await visit(20, {}, 2);
    expect(await rows("post IS NOT NULL AND status = 'waiting'")).toEqual([]);
    expect(new Set(opened).size).toBe(opened.length); // no page was opened twice
  });

  it("no sorter at all: jobs are still found, and nothing is decided", async () => {
    const { searches: found } = await visit(20, {
      makeSorter: () => {
        throw new SorterError("bad_key", "no key");
      },
    });
    expect(found.linkedin!.added).toBeGreaterThan(0);
    expect(await rows("status <> 'waiting'")).toEqual([]);
  });

  it("a closed job leaves the queue, and an unreadable one gets another try", async () => {
    linkedInAnswer = (kind) => (kind === "search" ? null : opened.length === 1 ? 404 : opened.length === 2 ? `${LONG} No longer accepting applications` : "Too short");
    const { reads } = await visit(0);
    expect(reads.linkedin).toMatchObject({ opened: 5, closed: 2, failed: 3 });
    expect((await rows("tries = 1")).every((r) => r.status === "waiting" && r.next_try_at)).toBe(true);
  });

  it("a failed search comes up again", async () => {
    linkedInAnswer = (kind, word) => (kind === "search" && word === "w1" ? 500 : null);
    expect((await visit(0)).searches.linkedin!.unfinished).toEqual(["w1"]);
    linkedInAnswer = () => null;
    expect((await visit(4)).searches.linkedin!.finished).toContain("w1");
  });
});

describe("the other sites", () => {
  const board = [
    { id: 1, title: "Ward Nurse", location: { name: "Leeds" } },
    { id: 2, title: "Ward Nurse", location: { name: "Dublin" } },
    { id: 3, title: "Night Nurse", location: { name: "N/A" } },
  ];

  it("company pages are read once a day, and jobs in the wrong place are never opened", async () => {
    await activatePlan(supabase, makePlan(onlySites("ats")), "edit");
    const pages: string[] = [];
    web = (url) => {
      if (!url.includes("greenhouse")) return null;
      if (url.endsWith("/jobs")) return pages.push("list") && { jobs: board };
      pages.push(url.split("/").at(-1)!);
      return { id: 1, title: "Ward Nurse", content: `<p>${LONG}</p>`, location: { name: "Leeds" } };
    };
    const { log, makeSorter } = fakeSorter({ place: (p) => (p === "Leeds" ? 0.95 : 0.05) });
    const first = await visit(9, { makeSorter });
    expect(first).toMatchObject({ wrongPlace: 1, sorted: 2 });
    expect(log.places[0]).toBe("WHERE THIS PERSON WANTS TO WORK\n- Leeds, United Kingdom: at the workplace");
    expect(log.places.slice(1).sort()).toEqual(["Dublin", "Leeds"]);
    expect(log.titles.sort()).toEqual(["Night Nurse", "Ward Nurse"]);
    await visit(10, { makeSorter });
    expect(pages).toEqual(["list", "1", "3"]);
    expect((await rows("status = 'waiting'")).map((r) => r.location)).toEqual(["Dublin"]);
    expect(searches).toEqual([]);
  });

  it("RemoteOK jobs are checked from the list's own text", async () => {
    await activatePlan(supabase, makePlan(onlySites("remote_ok")), "edit");
    let lists = 0;
    web = (url) => {
      if (!url.includes("remoteok")) return null;
      lists++;
      return Array.from({ length: 25 }, (_, i) => ({ id: `${lists}${i}`, position: `Nurse ${lists}-${i}`, company: "C", description: LONG, location: "Worldwide" }));
    };
    const perVisit: number[] = [];
    for (let hour = 8; hour < 14; hour++) perVisit.push((await visit(hour)).reads.remote_ok?.no ?? 0);
    expect(perVisit).toEqual([10, 10, 10, 10, 0, 0]);
    expect(lists).toBe(2);
    expect(await rows("read_at IS NOT NULL")).toEqual([]);
  });
});

describe("jobs in the app", () => {
  const listed = async () => (await db.query<{ job_id: string; job_state: string }>("SELECT job_id, job_state FROM jobs ORDER BY job_id")).rows;

  it("get their score straight away, and a job isn't saved twice when a visit stopped halfway", async () => {
    await visit(20, fakeSorter({ fit: 1 }));
    expect((await listed()).map((j) => j.job_id)).toEqual((await rows("status = 'good'")).map((r) => r.listing_id));
    expect(await listed()).toHaveLength(10);
    // The app got the job, but the visit ended before the queue knew.
    await db.exec("UPDATE job_queue SET status = 'waiting', claim_id = NULL WHERE status = 'good'");
    await db.exec("UPDATE jobs SET is_interested = false");
    await visit(21, fakeSorter({ fit: 1 }));
    expect((await db.query("SELECT 1 FROM jobs WHERE is_interested = false")).rows).toHaveLength(10);
  });

  it("without a score are scored, and stay on the list", async () => {
    await db.exec("INSERT INTO jobs (job_id, job_title, description) VALUES ('mine', 'Added by me', 'Care')");
    expect((await visit(0)).scored).toBe(1);
    expect((await db.query("SELECT job_state, total_score FROM jobs WHERE job_id = 'mine'")).rows).toEqual([{ job_state: "new", total_score: 14 }]);
  });
});

describe("after a plan change", () => {
  it("titles are sorted again, and kept texts are checked again without opening a page", async () => {
    await visit(20);
    expect(opened).toHaveLength(10);
    await activatePlan(supabase, makePlan({ likes: [] }), "edit");
    linkedInAnswer = (kind) => (kind === "detail" ? 999 : null);
    const better = fakeSorter({ fit: 1 });
    const { reads } = await visit(21, better);
    expect(reads.linkedin).toMatchObject({ good: 10 });
    expect(await rows("status = 'good' AND plan_version = 2")).toHaveLength(10);
    expect(await rows("status = 'waiting' AND title_plan_version IS DISTINCT FROM 2")).toEqual([]);
  });
});

it("knows when a site gives no place", () => {
  for (const none of ["", " ", "-", "N/A", "n.a.", "na", "Not specified"]) expect(NO_PLACE.test(none), none).toBe(true);
  for (const place of ["Nara", "Remote", "Naples", "東京", "Київ", "دبي"]) expect(NO_PLACE.test(place), place).toBe(false);
});

it("finds the company and the job in a company page's id", () => {
  expect(companyPageId("gh_big_co_123")).toEqual({ slug: "big_co", id: "123" });
  expect(companyPageId("lever_x_6ed76ce8-4156-4b60-b120-403538bd66cd")?.id).toBe("6ed76ce8-4156-4b60-b120-403538bd66cd");
});

describe("the first search after setup", () => {
  it("is short, and the visit after it leaves LinkedIn alone when there are other sites", async () => {
    await activatePlan(supabase, makePlan(onlySites("linkedin", "ats")), "setup");
    await visit(20, { quick: true });
    expect(new Set(searches.map((s) => s.split(" ")[0])).size).toBe(2);
    expect(opened).toHaveLength(5);
    const before = [searches.length, opened.length];
    await visit(20, { afterQuick: true });
    expect([searches.length, opened.length]).toEqual(before);
  });

  it("goes on with LinkedIn when that is the only site", async () => {
    await visit(20, { quick: true });
    await visit(20, { afterQuick: true });
    expect(opened.length).toBeGreaterThan(5);
  });
});

describe("progress", () => {
  it("knows about how long it takes, less with every job, and nothing at the end", async () => {
    const seen: VisitProgress[] = [];
    const { progress } = await visit(20, { hurry: true, onProgress: (p) => seen.push(p) });
    // The clock stands still here, so the time left is only the work that is left.
    const left = seen.filter((p) => p.etaAt).map((p) => Date.parse(p.etaAt!) - at(20)().getTime());
    expect(left[0]).toBeGreaterThan(3 * 60_000);
    expect(left[0]).toBeLessThan(7 * 60_000);
    expect(left).toEqual([...left].sort((a, b) => b - a));
    expect(left.at(-1)).toBeLessThan(60_000);
    expect(progress.etaAt).toBeNull();
  });

  it("searches little before it reads when the user asked for jobs", async () => {
    await visit(20, { hurry: true });
    expect([new Set(searches.map((s) => s.split(" ")[0])).size, opened.length]).toEqual([2, 10]);
  });

  it("shows each job being read, and adds up to what was stored", async () => {
    const seen: VisitProgress[] = [];
    const { progress } = await visit(20, { quick: true, onProgress: (p) => seen.push(p), makeSorter: fakeSorter({ fit: 1 }).makeSorter });
    expect(seen[0].sites).toMatchObject([{ id: "linkedin", state: "queued", found: 0 }]);
    expect(seen.some((p) => p.current?.state === "working")).toBe(true);
    expect(progress.sites[0]).toMatchObject({ state: "done", found: progress.found });
    expect(progress.current).toBeNull();
    expect(progress.planned).toBe(5);

    const stored = await rows();
    expect(progress.found).toBe(stored.length);
    expect(progress.checked).toBe(5);
    expect(progress.good).toBe(stored.filter((r) => r.status === "good").length);
    expect(progress.maybe).toBe(stored.filter((r) => r.status === "maybe").length);
    expect(progress.good + progress.maybe).toBe(progress.items.length);
    expect(progress.items.length).toBeGreaterThan(0);
  });

  it("says why a site stopped, and knows a visit with nothing to do", async () => {
    linkedInAnswer = () => 999;
    const blocked = await visit(20);
    expect(blocked.progress.sites[0]).toMatchObject({ state: "failed", error: blocked.problems[0] });
    // LinkedIn is paused now, so the next visit has nothing to do.
    expect(didNothing(await visit(21))).toBe(true);
  });

  it("keeps the reason jobs couldn't be checked", async () => {
    const summary = await visit(20, { makeSorter: () => { throw new SorterError("no_key" as never, "no key"); } });
    expect(summary.sorterProblem).toContain("can't be sorted");
    expect(summary.problems).toContain(summary.sorterProblem);
  });
});
