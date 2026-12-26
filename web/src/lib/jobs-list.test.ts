import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { JOB_LIST_TABS, fetchJobList, listHref, parseJobListFilters } from "./jobs-list";
import { getJobsTabCounts } from "./supabase/queries";

let db: PGlite;
let supabase: SupabaseClient;
vi.mock("@/utils/supabase/server", () => ({ createSupabaseServerClient: async () => supabase, createSupabaseStaticClient: () => supabase, isSupabaseConfigured: () => true }));

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
  await db.exec("INSERT INTO customized_resumes (name, email) VALUES ('x', 'x@example.com')");
  await db.exec(`INSERT INTO jobs (job_id, company, job_title, provider, job_state, status, total_score, resume_score, dream_score, is_interested, customized_resume_id, scraped_at) VALUES
    ('best',   'A', 'Nurse',   'linkedin', 'new',   'new', 90, 80, 100, NULL,  NULL, now() - interval '3 days'),
    ('ready',  'B', 'Teacher', 'linkedin', 'new',   'resume_generated', 80, 95, 65, true, (SELECT id FROM customized_resumes LIMIT 1), now() - interval '2 days'),
    ('old',    'C', 'Nurse',   'lever',    'new',   'new', NULL, 60, NULL, NULL, NULL, now() - interval '30 days'),
    ('low',    'D', 'Baker',   'linkedin', 'new',   'new', 20, 20, 20, NULL,  NULL, now() - interval '1 hour'),
    ('import', 'E', 'Nurse',   'imported', 'new',   'new', NULL, NULL, NULL, NULL, NULL, now()),
    ('maybe',  'F', 'Nurse',   'linkedin', 'maybe', 'new', 95, 95, 95, NULL,  NULL, now()),
    ('passed', 'G', 'Nurse',   'linkedin', 'new',   'new', 99, 99, 99, false, NULL, now()),
    ('sent',   'H', 'Nurse',   'linkedin', 'new',   'applied', 99, 99, 99, NULL, NULL, now())`);
}, 60_000);
afterAll(() => db.close());

const ids = async (tab: (typeof JOB_LIST_TABS)[number], params = "") =>
  (await fetchJobList(tab, 0, parseJobListFilters(new URLSearchParams(params)))).jobs.map((j) => j.job_id);

describe("the job lists", () => {
  it("shows each job in one list, with low and unscored ones last", async () => {
    expect(await ids("matches")).toEqual(["best", "low", "old", "import"]);
    expect(await ids("maybe")).toEqual(["maybe"]);
    expect(await ids("interested")).toEqual(["ready"]);
    expect(await ids("interested", "interest=false")).toEqual(["ready"]);
  });

  it("sorts", async () => {
    expect(await ids("matches", "sort=newest")).toEqual(["import", "low", "best", "old"]);
    expect((await ids("matches", "sort=dream")).slice(0, 2)).toEqual(["best", "low"]);
    expect((await ids("matches", "sort=ats")).slice(0, 2)).toEqual(["best", "old"]);
  });

  it("filters by score, falling back to the resume score, by source, words and interest", async () => {
    expect(await ids("matches", "minScore=50")).toEqual(["best", "old"]);
    expect(await ids("matches", "minScore=50&maxScore=85")).toEqual(["old"]);
    expect(await ids("interested", "minScore=85")).toEqual([]);
    expect(await ids("matches", "maxScore=60")).toEqual(["low", "old"]);
    expect(await ids("matches", "provider=lever")).toEqual(["old"]);
    expect(await ids("matches", "query=nurse")).toEqual(["best", "old", "import"]);
    expect(await ids("matches", "interest=false")).toEqual(["passed"]);
  });

  it("counts what the lists show", async () => {
    const counts = await getJobsTabCounts();
    expect(counts).toEqual({ matchesCount: 4, interestedCount: 1, readyCount: 1, maybeCount: 1, matchesTodayCount: 2 });
    expect((await fetchJobList("matches", 3, { sort: "total" }, 20)).jobs.map((j) => j.job_id)).toEqual(["import"]);
    expect((await fetchJobList("matches", 0, {}, 2)).total).toBe(4);
  });
});

describe("old addresses", () => {
  it("open the new list with their filters", () => {
    expect(listHref("interested", {})).toBe("/jobs/interested");
    expect(listHref("matches", { sort: "newest", query: "nurse", page: "2", selectedJobId: "1" })).toBe("/jobs/matches?sort=newest&query=nurse&selectedJobId=1");
  });
});
