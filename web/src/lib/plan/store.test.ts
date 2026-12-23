import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { getFullInitSql } from "@/lib/setup/schema";
import { activatePlan, deleteDraft, getPlanState, getPlanVersion, listPlanVersions, saveDraft } from "./store";
import { sanitizePlan } from "./validate";

/** The plan store through the real supabase-js client on a real PGlite database. */
let db: PGlite;
let supabase: SupabaseClient;

const plan = (name: string) => sanitizePlan({ directions: [{ name, terms: [name] }], notes: "it's 100% \"fine\"" });

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  const localFetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: localFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("plan store", () => {
  it("goes from no plan to a draft to an approved plan with history", async () => {
    expect(await getPlanState(supabase)).toEqual({ status: "none" });

    await saveDraft(supabase, { plan: plan("nurse"), origin: "upgrade" });
    await saveDraft(supabase, { plan: plan("ward nurse"), origin: "upgrade", changes: [{ id: "1" }] });
    const drafted = await getPlanState(supabase);
    expect(drafted).toMatchObject({ status: "draft", draft: { plan: plan("ward nurse"), changes: [{ id: "1" }] } });

    expect(await activatePlan(supabase, plan("ward nurse"), "upgrade", "fp1")).toBe(1);
    expect(await getPlanState(supabase)).toMatchObject({
      status: "active",
      active: { version: 1, plan: plan("ward nurse"), resumeFp: "fp1" },
      draft: null,
    });

    await saveDraft(supabase, { plan: plan("doctor"), origin: "proposal" });
    expect(await getPlanState(supabase)).toMatchObject({ status: "active", draft: { origin: "proposal" } });
    expect(await activatePlan(supabase, plan("doctor"), "proposal")).toBe(2);
    expect(await listPlanVersions(supabase)).toMatchObject([
      { version: 2, active: true, origin: "proposal" },
      { version: 1, active: false, origin: "upgrade" },
    ]);
    expect((await getPlanVersion(supabase, 1))?.plan).toEqual(plan("ward nurse"));
    expect(await getPlanVersion(supabase, 9)).toBeNull();
  });

  it("removes only the draft", async () => {
    await saveDraft(supabase, { plan: plan("x"), origin: "proposal" });
    await deleteDraft(supabase);
    expect(await getPlanState(supabase)).toMatchObject({ status: "active", draft: null });
  });

  it("reports a missing table as a pending update and other failures as errors", async () => {
    await db.exec(`ALTER TABLE search_plans RENAME TO search_plans_hidden`);
    const offline = createClient("http://shortlisted.local", "local", {
      global: { fetch: async () => { throw new Error("offline"); } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const fresh = createClient("http://shortlisted.local", "local", {
      global: { fetch: createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows) },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect(await getPlanState(fresh)).toEqual({ status: "update_pending" });
    expect((await getPlanState(offline)).status).toBe("error");
    await db.exec(`ALTER TABLE search_plans_hidden RENAME TO search_plans`);
  });
});
