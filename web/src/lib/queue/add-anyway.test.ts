import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserHttpClient } from "@/lib/impit-client";
import type { ActivePlan } from "@/lib/plan/store";
import { sanitizePlan } from "@/lib/plan/validate";
import { recordBlock } from "@/lib/scraper/cooldowns";
import { setLinkedInClientForTests } from "@/lib/scraper/linkedin-transport";
import type { LinkedInConfig } from "@/lib/scraper/types";
import { postQuestions, type SorterAnswers } from "@/lib/sorter";
import { addAnyway } from "./add-anyway";
import { countToday } from "./store";
import { openTestDb } from "./test-db";

let db: PGlite;
let supabase: SupabaseClient;
let opened = 0;
let status = 200;

const plan: ActivePlan = {
  version: 3,
  plan: sanitizePlan({ directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"], remoteTags: [] }] }),
  origin: "user" as never,
  resumeFp: null,
  approvedAt: null,
};
const context = { plan, linkedinConfig: {} as LinkedInConfig, timezone: "UTC" };
const answers: SorterAnswers = Object.fromEntries(
  Object.entries(postQuestions(plan.plan)).map(([key, q]) => [
    key,
    q.kind === "scale" ? { kind: "scale", value: 0.4 } : q.kind === "choice" ? { kind: "choice", choice: Object.keys(q.options).at(-1)!, odds: {} } : { kind: "yesno", yes: 0 },
  ])
);
const TEXT = "Care for patients on the ward, together with a small team of nurses and doctors. ".repeat(3);
const post = (jobId: string) => ({ job_id: jobId, company: "Clinic", job_title: "Nurse", level: null, location: "Leeds", description: TEXT, provider: "linkedin" });

setLinkedInClientForTests({
  fetch: async (url: string) => {
    opened++;
    await new Promise((resolve) => setImmediate(resolve));
    const body = `<h1 class="top-card-layout__title">Nurse</h1><div class="show-more-less-html__markup"><p>${TEXT}</p></div>`;
    return { status, url, headers: new Headers(), text: async () => (status === 200 ? body : ""), json: async () => ({}) };
  },
} as unknown as BrowserHttpClient);

async function row(jobId: string, values: Record<string, unknown> = {}): Promise<string> {
  const all: Record<string, unknown> = { source: "linkedin", listing_id: jobId, title: "Nurse", company: "Clinic", status: "waiting", ...values };
  const names = Object.keys(all);
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO job_queue (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    Object.values(all).map((v) => (v && typeof v === "object" ? JSON.stringify(v) : v))
  );
  return rows[0].id;
}
const job = async (jobId: string) => (await db.query<Record<string, unknown>>("SELECT * FROM jobs WHERE job_id = $1", [jobId])).rows[0];
const queued = async (id: string) => (await db.query<Record<string, unknown>>("SELECT * FROM job_queue WHERE id = $1", [id])).rows[0];

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(async () => {
  opened = 0;
  status = 200;
  // LinkedIn pages are opened after a pause.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => setImmediate(fn)) as unknown as typeof setTimeout);
  await db.exec("DELETE FROM job_queue; DELETE FROM jobs; DELETE FROM scraper_cooldowns");
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  setLinkedInClientForTests(null);
  await db.close();
});

describe("a job whose text is saved", () => {
  it("goes on the list at once, with the score it had, and nothing is opened", async () => {
    const id = await row("1", { status: "no", post: post("1"), answers, sorter: "google", plan_version: 3, score: 40 });
    expect(await addAnyway(supabase, id, context)).toEqual({ jobId: "1", needsScore: false });
    expect(await job("1")).toMatchObject({ job_state: "new", is_active: true, is_interested: null, description: TEXT, total_score: expect.any(Number) });
    expect(opened).toBe(0);
    expect(await queued(id)).toMatchObject({ status: "no" });
  });
  it("is scored again when the plan changed since", async () => {
    const id = await row("1", { status: "no", post: post("1"), answers, sorter: "google", plan_version: 2, score: 40 });
    expect(await addAnyway(supabase, id, context)).toEqual({ jobId: "1", needsScore: true });
    expect(await job("1")).toMatchObject({ total_score: null });
  });
});

describe("a job that has to be opened first", () => {
  it("is read, counts toward the day, and is still compared with the plan later", async () => {
    const id = await row("1", { status: "not_opened" });
    expect(await addAnyway(supabase, id, context)).toEqual({ jobId: "1", needsScore: true });
    expect(await job("1")).toMatchObject({ job_state: "new", description: expect.stringContaining("Care for patients") });
    expect(await queued(id)).toMatchObject({ status: "waiting", claim_id: null, post: expect.anything() });
    expect((await countToday(supabase, ["linkedin"], "UTC")).opened).toBe(1);
  });

  it("is opened only once when it is tapped twice", async () => {
    const id = await row("1");
    const results = await Promise.allSettled([addAnyway(supabase, id, context), addAnyway(supabase, id, context)]);
    expect(opened).toBe(1);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await addAnyway(supabase, id, context)).toEqual({ jobId: "1", needsScore: false });
    expect((await db.query("SELECT 1 FROM jobs")).rows).toHaveLength(1);
  });

  it("says so when it is closed", async () => {
    status = 404;
    const id = await row("1");
    await expect(addAnyway(supabase, id, context)).rejects.toMatchObject({ status: 410, message: expect.stringContaining("closed") });
    expect(await queued(id)).toMatchObject({ status: "closed" });
    expect(await job("1")).toBeUndefined();
  });

  it("opens nothing while LinkedIn has paused us", async () => {
    await recordBlock(supabase, "linkedin", "throttled", 429, null);
    const id = await row("1", { status: "failed" });
    await expect(addAnyway(supabase, id, context)).rejects.toMatchObject({ status: 503, message: expect.stringContaining("LinkedIn") });
    expect(opened).toBe(0);
    expect(await queued(id)).toMatchObject({ status: "failed", claim_id: null, read_at: null });
  });

  it("stops and pauses when LinkedIn says to slow down", async () => {
    status = 429;
    const id = await row("1");
    await expect(addAnyway(supabase, id, context)).rejects.toMatchObject({ status: 503 });
    expect(opened).toBe(1);
    expect(await queued(id)).toMatchObject({ status: "waiting", claim_id: null });
    expect((await db.query("SELECT pushed_back, cooldown_until FROM scraper_cooldowns")).rows).toEqual([{ pushed_back: true, cooldown_until: expect.anything() }]);
  });
});

describe("a job that is in the app already", () => {
  it("moves from Maybe to the list, and comes back when it was hidden or passed on", async () => {
    for (const values of ["'maybe', true, NULL", "'maybe', false, NULL", "'new', true, false"]) {
      await db.exec(`DELETE FROM jobs; DELETE FROM job_queue; INSERT INTO jobs (job_id, job_title, job_state, is_active, is_interested) VALUES ('1', 'Nurse', ${values})`);
      expect(await addAnyway(supabase, await row("1", { status: "maybe" }), context)).toEqual({ jobId: "1", needsScore: false });
      expect(await job("1")).toMatchObject({ job_state: "new", is_active: true, is_interested: null });
    }
    expect(opened).toBe(0);
  });
  it("says so when the job is no longer on record", async () => {
    await expect(addAnyway(supabase, "00000000-0000-0000-0000-000000000009", context)).rejects.toMatchObject({ status: 404 });
  });
});
