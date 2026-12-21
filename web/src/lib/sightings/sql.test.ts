import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";

/** The search funnel SQL functions (migration 20261221_03_job_sightings) on a real PGlite database. */
describe("job_sightings functions", () => {
  let db: PGlite;
  const run = "11111111-1111-4111-8111-111111111111";

  beforeAll(async () => {
    db = await PGlite.create();
    await bootstrapLocalDatabase(db, getFullInitSql());
    await db.exec(`
      INSERT INTO jobs (job_id, company, job_title, total_score, is_interested, application_date) VALUES
        ('li-1', 'Acme', 'Support Engineer', 82, true, now()),
        ('li-2', 'Beta', 'Support Engineer', 40, false, NULL);
      INSERT INTO job_sightings (run_id, listing_id, source, query, stage, skip_reason, matched_job_id, checked_by, check_score, checked_at, seen_at) VALUES
        ('${run}', 'li-1', 'linkedin', 'support engineer', 'saved', NULL, NULL, NULL, NULL, NULL, now()),
        ('${run}', 'li-2', 'linkedin', 'support engineer', 'saved', NULL, NULL, NULL, NULL, NULL, now()),
        ('${run}', 'li-1', 'linkedin', 'customer engineer', 'known', NULL, 'li-1', NULL, NULL, NULL, now()),
        ('${run}', 'li-3', 'linkedin', 'support engineer', 'skipped', 'seniority', NULL, 'spot_check', 71, now(), now()),
        ('${run}', 'li-4', 'linkedin', 'support engineer', 'skipped', 'low_title_match', NULL, NULL, NULL, NULL, now() - interval '120 days'),
        ('${run}', 'li-5', 'linkedin', 'support engineer', 'saved', NULL, NULL, NULL, NULL, NULL, now() - interval '120 days');
    `);
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it("counts a run per source, joining scores from jobs", async () => {
    const { rows } = await db.query<{ f: { sources: Record<string, number | string>[] } }>(
      `SELECT public.get_run_funnel('${run}') AS f`
    );
    const [li] = rows[0].f.sources;
    expect(li).toMatchObject({ source: "linkedin", seen: 6, saved: 3, known: 1, skipped: 2, scored: 3, good: 2, great: 2, checked: 1, rescued: 1 });
  });

  it("rolls up old skipped sightings and keeps saved ones", async () => {
    const { rows } = await db.query<{ n: number }>(`SELECT public.roll_up_old_sightings(90) AS n`);
    expect(rows[0].n).toBe(1);
    const left = await db.query<{ listing_id: string }>(`SELECT listing_id FROM job_sightings ORDER BY listing_id`);
    expect(left.rows.map((r) => r.listing_id)).toEqual(["li-1", "li-1", "li-2", "li-3", "li-5"]);
    const totals = await db.query<{ count: number; skip_reason: string }>(`SELECT count, skip_reason FROM search_stats_daily`);
    expect(totals.rows).toEqual([{ count: 1, skip_reason: "low_title_match" }]);
    // Running it again adds nothing.
    const again = await db.query<{ n: number }>(`SELECT public.roll_up_old_sightings(90) AS n`);
    expect(again.rows[0].n).toBe(0);
  });

  it("reports performance per search, with distinct totals and checks", async () => {
    const { rows } = await db.query<{
      p: { searches: Record<string, number | string>[]; totals: Record<string, number>; checks: Record<string, number> };
    }>(`SELECT public.get_search_performance(30) AS p`);
    const { searches, totals, checks } = rows[0].p;
    const support = searches.find((s) => s.query === "support engineer");
    const customer = searches.find((s) => s.query === "customer engineer");
    expect(support).toMatchObject({ seen: 3, saved: 2, skipped: 1, scored: 2, good: 1, great: 1, interested: 1, applied: 1, passed: 1 });
    expect(customer).toMatchObject({ seen: 1, known: 1, good: 1 });
    expect(totals).toMatchObject({ jobs: 2, scored: 2, good: 1, great: 1 });
    expect(checks).toMatchObject({ checked: 1, rescued: 1, manual_checked: 0 });
  });
});
