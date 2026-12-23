import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { getFullInitSql } from "@/lib/setup/schema";
import { isOpenWithoutPlan, safeNextPath } from "./plan-cookie";
import { approvePlan, draftPlanFor, getPlanView, preparePlanGate, proposeFor, resolveChanges, restoreVersion, savePlanDraft } from "./service";

/** Reviewing, editing and undoing a plan on a real PGlite database. */
let db: PGlite;
let supabase: SupabaseClient;

const setResume = (title: string, phone = "1") =>
  db.exec(`DELETE FROM base_resume; INSERT INTO base_resume (resume_data) VALUES ('${JSON.stringify({
    name: "Ann", phone, location: "Singapore", skills: ["Triage"], experience: [{ job_title: title, company: "X", start_date: "2020", end_date: "Present" }],
  })}');`);

const change = (over: object) => async () =>
  JSON.stringify({ changes: [{ op: "add_terms", direction: "cook", terms: ["line cook"], reason: "New role", ...over }] });

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    DELETE FROM search_plans; DELETE FROM app_settings;
    INSERT INTO app_settings (id, linkedin_search_queries, scraping_sources, linkedin_location)
    VALUES ('00000000-0000-0000-0000-000000000001', '["cook","chef"]', '["linkedin"]', 'Singapore');`);
  await setResume("Cook");
});

afterAll(async () => {
  await db.close();
});

const approveFirst = async () => {
  await preparePlanGate(supabase);
  return approvePlan(supabase, { plan: (await getPlanView(supabase)).plan, version: null });
};

it("says when a plan was only worked out from the settings", async () => {
  expect(await getPlanView(supabase)).toMatchObject({ status: "review", saved: false });
});

it("asks for a review once, keeps edits to it, then lets the app open", async () => {
  expect(await preparePlanGate(supabase)).toBe("review");
  const view = await getPlanView(supabase);
  expect(view).toMatchObject({ status: "review", saved: true, version: null, plan: { directions: [{ terms: ["cook", "chef"] }] } });
  await savePlanDraft(supabase, { ...view.plan, notes: "No fish" });
  expect(await preparePlanGate(supabase)).toBe("review");
  const { plan } = await getPlanView(supabase);
  expect(plan.notes).toBe("No fish");
  expect(await approvePlan(supabase, { plan, version: null })).toMatchObject({ version: 1 });
  expect(await preparePlanGate(supabase)).toBe("ready");
  expect((await getPlanView(supabase)).history).toMatchObject([{ version: 1, origin: "upgrade", active: true }]);
});

it("refuses a plan that can't search and a save over someone else's", async () => {
  await approveFirst();
  const { plan } = await getPlanView(supabase);
  await expect(approvePlan(supabase, { plan: { ...plan, directions: [] }, version: 1 })).rejects.toMatchObject({ status: 400 });
  await expect(approvePlan(supabase, { plan, version: null })).rejects.toMatchObject({ status: 409 });
  await expect(savePlanDraft(supabase, plan)).rejects.toMatchObject({ status: 409 });
  expect(await approvePlan(supabase, { plan: { ...plan, notes: "x" }, version: 1 })).toMatchObject({ version: 2 });
});

it("drafts from words, saving it only until a plan is approved", async () => {
  const llm = async () => JSON.stringify({ directions: [{ name: "Baker", priority: "main", suggested: false, terms: ["baker"] }] });
  await draftPlanFor(supabase, { words: "I want to bake", setup: true }, llm);
  expect(await getPlanView(supabase)).toMatchObject({ status: "review", plan: { ownWords: "I want to bake", directions: [{ name: "Baker" }] } });
  await approvePlan(supabase, { plan: (await getPlanView(supabase)).plan, version: null });
  await draftPlanFor(supabase, { words: "Something else" }, llm);
  expect(await getPlanView(supabase)).toMatchObject({ status: "active", plan: { ownWords: "I want to bake" } });
});

describe("proposed changes", () => {
  it("notices a new role in the resume but not a new phone number", async () => {
    await approveFirst();
    await setResume("Cook", "2");
    expect((await getPlanView(supabase)).resumeChanged).toBe(false);
    await setResume("Head Chef");
    expect((await getPlanView(supabase)).resumeChanged).toBe(true);
    await proposeFor(supabase, "", change({}));
    const view = await getPlanView(supabase);
    expect(view.changes).toMatchObject([{ id: "c1", op: "add_terms", reason: "New role" }]);
    expect(await preparePlanGate(supabase)).toBe("ready");
    expect(await resolveChanges(supabase, ["c1"])).toMatchObject({ version: 2, plan: { directions: [{ terms: ["cook", "chef", "line cook"] }] } });
    expect(await getPlanView(supabase)).toMatchObject({ changes: [], resumeChanged: false });
  });

  it("survives a hand edit made in between, and turning all down changes nothing", async () => {
    await approveFirst();
    await proposeFor(supabase, "more", change({}));
    const { plan } = await getPlanView(supabase);
    await approvePlan(supabase, { plan: { ...plan, notes: "Mine" }, version: 1 });
    expect((await getPlanView(supabase)).changes).toHaveLength(1);
    expect(await resolveChanges(supabase, [])).toMatchObject({ version: 2, plan: { notes: "Mine", directions: [{ terms: ["cook", "chef"] }] } });
    expect((await getPlanView(supabase)).changes).toEqual([]);
  });

  it("stops pointing out the resume when nothing needs to change", async () => {
    await approveFirst();
    await setResume("Head Chef");
    expect(await proposeFor(supabase, "", async () => '{"changes":[]}')).toEqual([]);
    expect((await getPlanView(supabase)).resumeChanged).toBe(false);
  });
});

it("brings back an earlier version as a new one", async () => {
  await approveFirst();
  const { plan } = await getPlanView(supabase);
  await approvePlan(supabase, { plan: { ...plan, notes: "Second" }, version: 1 });
  expect(await restoreVersion(supabase, 1)).toMatchObject({ version: 3, plan: { notes: "" } });
  expect((await getPlanView(supabase)).history.map((h) => [h.version, h.origin])).toEqual([[3, "undo"], [2, "edit"], [1, "upgrade"]]);
  await expect(restoreVersion(supabase, 9)).rejects.toMatchObject({ status: 404 });
});

it("never treats an unreadable database as having no plan", async () => {
  const offline = createClient("http://shortlisted.local", "local", {
    global: { fetch: async () => { throw new Error("offline"); } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  expect(await preparePlanGate(offline)).toBe("unknown");
  expect((await getPlanView(offline)).status).toBe("error");
  await expect(approvePlan(offline, { plan: {}, version: null })).rejects.toMatchObject({ status: 503 });
});

it("only goes on to pages of this app", () => {
  expect(safeNextPath("/jobs/new?page=2")).toBe("/jobs/new?page=2");
  for (const bad of [null, "", "https://x.test", "//x.test", "/\\x.test", "/\tx", "/api/data/export"]) expect(safeNextPath(bad)).toBe("/");
  expect(isOpenWithoutPlan("/settings")).toBe(true);
  expect(isOpenWithoutPlan("/planner")).toBe(false);
  expect(isOpenWithoutPlan("/")).toBe(false);
});
