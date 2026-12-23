import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { loadScraperSettings } from "@/lib/scraper/supabase-utils";
import { getFullInitSql } from "@/lib/setup/schema";
import { SightingRecorder } from "@/lib/sightings/recorder";
import { decidePlan, isPausedForPlan, PLAN_PAUSED_MESSAGE } from "./gate";
import { planFromSettings } from "./from-settings";
import { activatePlan, saveDraft } from "./store";
import { loadTermRuns, markTermsRun } from "./term-runs";
import { sanitizePlan } from "./validate";

/** What a run does with and without an approved plan, on a real PGlite database. */
let db: PGlite;
let supabase: SupabaseClient;

const plan = sanitizePlan({
  ownWords: "Hospital work",
  directions: [
    { id: "ward", name: "Ward nurse", terms: ["ward nurse", "staff nurse"] },
    { id: "clinic", name: "Clinic", priority: "fine", terms: ["clinic nurse"] },
  ],
  locations: [{ name: "Singapore", workModes: ["onsite"] }],
  jobTypes: ["full_time", "part_time"],
  blockedCompanies: ["Acme"],
  sources: [{ id: "linkedin" }, { id: "careers_future" }, { id: "ats", enabled: false }],
});

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  const localFetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: localFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}, 60_000);

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await db.exec(`
    DELETE FROM search_plans; DELETE FROM search_term_runs; DELETE FROM automation_runs; DELETE FROM app_settings;
    INSERT INTO app_settings (id, linkedin_search_queries, scraping_sources, linkedin_location, linkedin_job_type, linkedin_f_wt)
    VALUES ('00000000-0000-0000-0000-000000000001', '["cook","chef"]', '["linkedin"]', 'Singapore', 'F', '2');
  `);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.close();
});

describe("decidePlan", () => {
  const draft = { id: "1", plan, origin: "upgrade" as const, changes: [], resumeFp: null };
  it("runs an approved plan, waits for a draft, and keeps GitHub going until the app is opened", () => {
    const active = { version: 1, plan, origin: "setup" as const, resumeFp: null, approvedAt: null };
    expect(decidePlan({ status: "active", active, draft }, false)).toBe("plan");
    expect(decidePlan({ status: "draft", draft }, false)).toBe("paused");
    expect(decidePlan({ status: "draft", draft }, true)).toBe("paused");
    expect(decidePlan({ status: "none" }, false)).toBe("paused");
    expect(decidePlan({ status: "none" }, true)).toBe("converted");
    expect(decidePlan({ status: "update_pending" }, false)).toBe("converted");
    expect(() => decidePlan({ status: "error", message: "offline" }, true)).toThrow(/offline/);
  });
});

describe("isPausedForPlan", () => {
  const rows = async () => (await db.query<{ status: string; summary: string }>(`SELECT status, summary FROM automation_runs`)).rows;

  it("says why once a day, however often it is asked", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    const now = Date.now();
    expect(await isPausedForPlan(supabase, { now })).toEqual({ paused: true, recorded: true });
    expect(await isPausedForPlan(supabase, { now: now + 3_600_000 })).toEqual({ paused: true, recorded: false });
    expect(await rows()).toEqual([{ status: "skipped", summary: PLAN_PAUSED_MESSAGE }]);
    expect(await isPausedForPlan(supabase, { now: now + 24 * 3_600_000 })).toEqual({ paused: true, recorded: true });
  });

  it("lets runs through with a plan, or on GitHub before the updated app was opened", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    expect((await isPausedForPlan(supabase)).paused).toBe(false);
    await saveDraft(supabase, { plan, origin: "upgrade" });
    expect((await isPausedForPlan(supabase, { record: false })).paused).toBe(true);
    await activatePlan(supabase, plan, "upgrade");
    expect((await isPausedForPlan(supabase)).paused).toBe(false);
    expect(await rows()).toEqual([]);
  });
});

describe("loadScraperSettings", () => {
  it("searches with the approved plan", async () => {
    await activatePlan(supabase, plan, "setup");
    const s = await loadScraperSettings(supabase);
    expect(s).toMatchObject({
      planVersion: 1,
      allTerms: ["ward nurse", "staff nurse", "clinic nurse"],
      linkedinQueries: ["ward nurse", "staff nurse", "clinic nurse"],
      scrapingSources: ["linkedin", "careers_future"],
      linkedinConfig: { location: "Singapore", jobType: "F,P", f_WT: "1" },
      careersFutureConfig: { employmentTypes: ["Full Time", "Permanent", "Part Time"] },
      dreamJobProfile: { blacklisted_companies: ["Acme"] },
    });
    expect(s.linkedinLookbacks["ward nurse"]).toBe("r604800");
  });

  it("shortens the look-back of words that just ran, and remembers runs per site", async () => {
    await activatePlan(supabase, plan, "setup");
    await markTermsRun(supabase, "linkedin", ["Ward Nurse"]);
    await markTermsRun(supabase, "linkedin", ["ward nurse"]);
    expect((await loadTermRuns(supabase, "linkedin"))?.size).toBe(1);
    expect((await loadTermRuns(supabase, "careers_future"))?.size).toBe(0);
    const s = await loadScraperSettings(supabase);
    expect(s.linkedinLookbacks["ward nurse"]).toBe("r86400");
    expect(s.linkedinLookbacks["staff nurse"]).toBe("r604800");
  });

  it("searches what the old settings did before there is a plan", async () => {
    const s = await loadScraperSettings(supabase);
    expect(s).toMatchObject({
      planVersion: null,
      linkedinQueries: ["cook", "chef"],
      careersFutureQueries: ["cook", "chef"],
      scrapingSources: ["linkedin"],
      linkedinConfig: { location: "Singapore", jobType: "F", f_WT: "2" },
    });
    expect(s.plan).toEqual(planFromSettings({ linkedin_search_queries: ["cook", "chef"], scraping_sources: ["linkedin"], linkedin_location: "Singapore", linkedin_job_type: "F", linkedin_f_wt: "2" }));
  });

  it("fails instead of guessing when the plan can't be read", async () => {
    const offline = createClient("http://shortlisted.local", "local", {
      global: { fetch: async () => { throw new Error("offline"); } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await expect(loadScraperSettings(offline)).rejects.toThrow(/search plan/);
  });
});

it("notes the plan version and direction on each sighting", async () => {
  const recorder = new SightingRecorder("fp", { version: 3, directions: new Map([["ward nurse", "ward"]]) });
  recorder.saved({ listingId: "p1", source: "linkedin", query: "Ward Nurse", title: "Nurse" });
  recorder.saved({ listingId: "p2", source: "ats", title: "Nurse" });
  expect(await recorder.flush(supabase, null)).toEqual({ inserted: 2, updated: 0 });
  const { rows } = await db.query(`SELECT listing_id, plan_version, direction FROM job_sightings WHERE listing_id IN ('p1','p2') ORDER BY 1`);
  expect(rows).toEqual([
    { listing_id: "p1", plan_version: 3, direction: "ward" },
    { listing_id: "p2", plan_version: 3, direction: null },
  ]);
});
