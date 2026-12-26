import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { activatePlan } from "@/lib/plan/store";
import { sanitizePlan } from "@/lib/plan/validate";
import { openTestDb } from "@/lib/queue/test-db";
import type { Job, ScoreBreakdown } from "@/types";
import { explainJob } from "./explain";
import { needsExplanation, reasonsAgainst, reasonsFor } from "./explained";

const ask = vi.hoisted(() => vi.fn<(options: { prompt: string }) => Promise<string>>());
vi.mock("@/lib/llm/gateway", async (original) => ({ ...(await original<object>()), callLLM: ask }));

let db: PGlite;
let supabase: SupabaseClient;

const resume = {
  name: "Mira Holt",
  email: "mira.holt@example.com",
  phone: "+44 7700 900123",
  location: "12 Elm Road, Leeds LS1 4AB",
  links: { linkedin: "https://linkedin.com/in/miraholt" },
  summary: "Mira Holt is a nurse. Reach me at mira.holt@example.com or +44 7700 900123.",
  skills: ["Wound care"],
  experience: [{ job_title: "Ward Nurse", company: "St Mary Hospital", start_date: "2019", end_date: "2024", bullets: ["Led nights, see linkedin.com/in/miraholt"] }],
  education: [{ degree: "BSc Nursing", institution: "Leeds University" }],
  projects: [{ name: "Handover guide", url: "https://miraholt.example.com/guide", bullets: ["Wrote it"] }],
};
const plan = sanitizePlan({
  brief: "I'm Mira Holt and I want a calm ward.",
  directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"] }],
  locations: [{ name: "Leeds, United Kingdom", workModes: ["onsite"] }],
  dealbreakers: ["Night shifts", "Needs a car"],
  likes: [{ text: "Free parking", weight: "important" }, { text: "Training", weight: "nice" }],
});
const breakdown: ScoreBreakdown = {
  scored_by: "sorter",
  hard_skills_score: 38, experience_score: 10, seniority_score: 15, culture_fit_score: 5,
  want_direction_score: 44, want_level_score: 17, want_setup_score: 17, want_likes_score: 15,
  limits: [{ limit: "Night shifts", status: "broken", quote: null }],
  likes: [{ like: "Free parking", weight: "important", status: "yes", quote: null }, { like: "Training", weight: "nice", status: "unknown", quote: null }],
  matched_skills: [], skill_gaps: [],
};
const answer = {
  matched_skills: ["Wound care"], skill_gaps: ["Pediatrics"], key_strengths: ["Five years on a ward"], red_flags: [], want_summary: "It is ward work.", actionable_advice: "Name your ward.",
  hard_skills_score: 0, total_score: 3, scored_by: "me",
  limits: [{ id: "L2", status: "broken", quote: "You need your own car every day" }, { id: "L1", status: "broken", quote: "Nights are required" }],
  likes: [{ id: "K2", answer: "yes", quote: "Paid training every year" }],
};
const read = async () => (await db.query<Job>("SELECT * FROM jobs WHERE job_id = '1'")).rows[0];

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
  await db.query("INSERT INTO base_resume (resume_data) VALUES ($1)", [JSON.stringify(resume)]);
  await activatePlan(supabase, plan, "setup");
}, 60_000);
beforeEach(async () => {
  ask.mockReset().mockResolvedValue(JSON.stringify(answer));
  await db.exec("DELETE FROM jobs; DELETE FROM company_profiles");
  await db.query(
    `INSERT INTO jobs (job_id, job_title, company, description, resume_score, dream_score, total_score, score_breakdown, job_state)
     VALUES ('1', 'Nurse', 'Clinic Ltd', 'Care on a ward. You need your own car every day. Paid training every year.', 70, 90, 80, $1, 'maybe')`,
    [JSON.stringify(breakdown)]
  );
});
afterAll(() => db.close());

describe("explaining a job", () => {
  it("adds what fits and what is missing, and changes neither the score nor the tab", async () => {
    expect(needsExplanation(await read())).toBe(true);
    await explainJob(supabase, "1");
    const job = await read();
    expect(job).toMatchObject({ resume_score: 70, dream_score: 90, total_score: 80, job_state: "maybe" });
    expect(job.score_breakdown).toMatchObject({ scored_by: "sorter", hard_skills_score: 38, skill_gaps: ["Pediatrics"], want_summary: "It is ward work." });
    expect(job.score_breakdown).not.toHaveProperty("total_score");
    expect(needsExplanation(job)).toBe(false);
  });

  it("keeps what the sorter thought, and shows a limit as broken only with a real line", async () => {
    const { limits, likes } = await explainJob(supabase, "1");
    expect(limits).toEqual([
      { limit: "Night shifts", status: "unclear", quote: null, sorter: "broken" }, // the line is made up
      { limit: "Needs a car", status: "broken", quote: "You need your own car every day", sorter: "fine" },
    ]);
    expect(likes).toMatchObject([{ like: "Free parking", status: "yes", quote: null }, { like: "Training", status: "yes", quote: "Paid training every year" }]);
  });

  it("is written once, also when two screens open the job together", async () => {
    await Promise.all([explainJob(supabase, "1"), explainJob(supabase, "1")]);
    await explainJob(supabase, "1");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("keeps the one that was there first when another device was faster", async () => {
    ask.mockImplementation(async () => {
      await db.query("UPDATE jobs SET score_breakdown = $1", [JSON.stringify({ ...breakdown, explained_at: "2026-12-26T00:00:00Z", skill_gaps: ["First"] })]);
      return JSON.stringify(answer);
    });
    expect((await explainJob(supabase, "1")).skill_gaps).toEqual(["First"]);
    expect((await read()).score_breakdown?.skill_gaps).toEqual(["First"]);
  });

  it("saves nothing when the AI fails, so it can be tried again", async () => {
    ask.mockRejectedValueOnce(new Error("429 quota"));
    await expect(explainJob(supabase, "1")).rejects.toThrow("429");
    expect(needsExplanation(await read())).toBe(true);
    await explainJob(supabase, "1");
    expect(needsExplanation(await read())).toBe(false);
  });

  it("sends the work, but never the name, email, phone, address or links", async () => {
    await explainJob(supabase, "1");
    const { prompt } = ask.mock.calls[0][0];
    for (const needed of ["St Mary Hospital", "2019", "Leeds University", "Handover guide", "Wound care", "calm ward", "Night shifts", "Free parking"]) expect(prompt).toContain(needed);
    for (const secret of ["Mira", "Holt", "example.com", "900123", "Elm Road", "LS1", "linkedin"]) expect(prompt.toLowerCase(), secret).not.toContain(secret.toLowerCase());
  });

  it("uses what was found about the company earlier", async () => {
    await db.exec("INSERT INTO company_profiles (company_name, culture_summary) VALUES ('clinic', 'Nurses like the parking.'), ('clinic ltd', 'Nurses like the parking.')");
    ask.mockResolvedValue(JSON.stringify({ ...answer, likes: [{ id: "K1", answer: "yes", quote: "Nurses like the parking" }] }));
    expect((await explainJob(supabase, "1")).likes?.[0]).toMatchObject({ status: "yes", quote: "Nurses like the parking", source: "company" });
  });
});

it("cards show short points until a job is explained", () => {
  const job = { score_breakdown: breakdown };
  expect(reasonsFor(job)).toEqual(["You have most of the skills it asks for", "The kind of work you want", "The right level for you", "The work setup you want", "Free parking"]);
  expect(reasonsAgainst(job)).toEqual(["Your experience is only a partial match"]);
  const explained = { score_breakdown: { ...breakdown, explained_at: "x", key_strengths: ["Five years"], skill_gaps: [] } };
  expect([reasonsFor(explained), reasonsAgainst(explained)]).toEqual([["Five years"], []]);
});
