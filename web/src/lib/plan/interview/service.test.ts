import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { getFullInitSql } from "@/lib/setup/schema";
import { approvePlan, getPlanView, preparePlanGate, restoreVersion } from "../service";
import { changeAction, interviewAction, stepBack } from "./service";
import type { InterviewTurn } from "./types";

/** The planning interview and later changes on a real PGlite database, with a scripted AI. */
let db: PGlite;
let supabase: SupabaseClient;

const setResume = (title: string) =>
  db.exec(`DELETE FROM base_resume; INSERT INTO base_resume (resume_data) VALUES ('${JSON.stringify({
    name: "Ann", location: "Singapore", skills: ["Triage"], experience: [{ job_title: title, company: "X", start_date: "2020", end_date: "Present" }],
  })}');`);

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    DELETE FROM search_plans; DELETE FROM plan_interviews; DELETE FROM app_settings;
    INSERT INTO app_settings (id, linkedin_search_queries, scraping_sources, linkedin_location)
    VALUES ('00000000-0000-0000-0000-000000000001', '["cook","chef"]', '["linkedin"]', 'Singapore');`);
  await setResume("Cook");
});

afterAll(async () => {
  vi.restoreAllMocks();
  await db.close();
});

const ask = (text: string) => ({ type: "question", question: { text, help: "", multiple: false, options: ["Yes", "No"] }, recap: {}, edits: [], brief: "" });
const recap = (brief = "You want to bake.") => ({ type: "recap", question: {}, recap: { brief, missing: [], clashes: [], companyMatters: true } });
const draft = {
  directions: [{ name: "Baker", priority: "main", suggested: false, reason: "", terms: ["baker"], remote_tags: [] }],
  dealbreakers: [{ text: "No nights", from: 1 }, { text: "No travel", from: 7 }],
  likes: [{ text: "Bread", about: "job", weight: "important", from: 1 }],
};
const moreWords = { type: "change", question: {}, edits: [{ op: "add_terms", direction: "cook", terms: ["line cook"] }], brief: "You want to cook on the line." };
const noChange = { type: "change", question: {}, edits: [], brief: "" };

/** Gives these answers in order. A string is sent as it is, so "" is a failure. */
const ai = (...answers: (object | string)[]) => async () => {
  const next = answers.shift();
  if (next === undefined) throw new Error("The AI was asked more often than expected");
  return typeof next === "string" ? next : JSON.stringify(next);
};

const basics = {
  place: { name: "Singapore", geoId: "102454443" },
  workModes: ["onsite"],
  jobTypes: ["full_time"],
  salaryFloor: { amount: 3000, currency: "SGD", period: "month" },
  workAuthorization: "",
};
const yes = { choices: ["Yes"], text: "" };
const start = (...answers: (object | string)[]) => interviewAction(supabase, { action: "start", basics }, ai(...answers));
const view = () => getPlanView(supabase);
const approveFirst = async () => {
  await preparePlanGate(supabase);
  return approvePlan(supabase, { plan: (await view()).plan, version: null });
};

describe("planning interview", () => {
  it("goes from the basics through questions and the recap to a plan to review", async () => {
    let { interview } = await start(ask("Bread or cake?"));
    expect(interview).toMatchObject({ kind: "full", basics, turns: [{ question: { text: "Bread or cake?" }, answer: null }], recap: null });
    ({ interview } = await interviewAction(supabase, { action: "answer", revision: interview!.revision, answer: yes }, ai(recap())));
    expect(interview?.recap?.brief).toBe("You want to bake.");

    const done = await interviewAction(supabase, { action: "create", revision: interview!.revision, dreamMode: true }, ai(draft));
    expect(done).toEqual({ interview: null });
    expect(await view()).toMatchObject({
      status: "review", origin: "interview", interview: null,
      plan: {
        brief: "You want to bake.", salaryFloor: basics.salaryFloor, dreamMode: true,
        directions: [{ name: "Baker" }], dealbreakers: ["No nights"], likes: [{ text: "Bread", guessed: false }],
      },
    });
    // What they said is kept.
    const { rows } = await db.query<{ status: string; turns: unknown[] }>("SELECT status, turns FROM plan_interviews");
    expect(rows).toMatchObject([{ status: "done", turns: [{ answer: { choices: ["Yes"] } }] }]);
  });

  it("saves the answer when the AI fails, so trying again is enough", async () => {
    const first = await start(ask("A?"));
    const failed = await interviewAction(supabase, { action: "answer", revision: first.interview!.revision, answer: yes }, ai(""));
    expect(failed).toMatchObject({ failed: true, interview: { turns: [{ answer: { choices: ["Yes"] } }] } });
    const { interview } = await view();
    const next = await interviewAction(supabase, { action: "next", revision: interview!.revision }, ai(ask("B?")));
    expect(next.interview?.turns).toHaveLength(2);
  });

  it("turns away a second tab that answers an older question", async () => {
    const { interview } = await start(ask("A?"));
    const body = { action: "answer", revision: interview!.revision, answer: yes };
    await interviewAction(supabase, body, ai(ask("B?")));
    await expect(interviewAction(supabase, body, ai())).rejects.toMatchObject({ status: 409 });
    expect((await view()).interview?.turns).toHaveLength(2);
  });

  it("goes back, finishes early, takes a correction and asks more", async () => {
    let { interview } = await start(ask("A?"));
    const act = async (action: string, over: object, ...answers: (object | string)[]) =>
      ({ interview } = await interviewAction(supabase, { action, revision: interview!.revision, ...over }, ai(...answers)));
    await act("answer", { answer: { skipped: true } }, ask("B?"));
    await act("back", {});
    expect(interview?.turns).toMatchObject([{ question: { text: "A?" }, answer: null }]);
    await act("answer", { answer: yes }, ask("B?"));
    await act("finish", {}, recap());
    expect(interview?.turns).toHaveLength(1); // the open question is dropped
    await act("correct", { text: "Not cakes" }, recap("You want to bake bread."));
    expect(interview).toMatchObject({ recap: { brief: "You want to bake bread." }, turns: [{}, { question: null, answer: { text: "Not cakes" } }] });
    await act("more", {}, ask("C?"));
    expect(interview).toMatchObject({ recap: null });
    await act("finish", {}, recap());
    await act("basics", { basics: { ...basics, salaryFloor: null } }, recap());
    expect(interview?.basics.salaryFloor).toBeNull();
  });

  it("keeps the interview when the plan can't be made, and offers a simple one", async () => {
    const { interview } = await start(recap());
    const failed = await interviewAction(supabase, { action: "create", revision: interview!.revision }, ai("sorry"));
    expect(failed).toMatchObject({ failed: true, interview: { recap: { brief: "You want to bake." } } });
    await interviewAction(supabase, { action: "simple", revision: interview!.revision }, ai());
    expect(await view()).toMatchObject({ interview: null, plan: { brief: "You want to bake.", directions: [{ terms: ["cook", "chef"] }] } });
  });

  it("never uses a new database's sample titles in setup", async () => {
    await interviewAction(supabase, { action: "start", basics, setup: true }, ai(ask("A?")));
    expect(await view()).toMatchObject({ origin: "setup", plan: { directions: [] } });
  });

  it("suggests a new plan next to the one in use, which stays in use until it is applied", async () => {
    await approveFirst();
    const { interview } = await start(recap());
    await interviewAction(supabase, { action: "create", revision: interview!.revision }, ai(draft));
    expect(await view()).toMatchObject({ status: "active", version: 1, plan: { directions: [{ name: "cook" }] }, proposal: { directions: [{ name: "Baker" }] } });
    await expect(start()).rejects.toMatchObject({ status: 409 });
    await changeAction(supabase, { action: "apply" }, ai());
    expect(await view()).toMatchObject({ version: 2, proposal: null, plan: { brief: "You want to bake." }, history: [{ origin: "interview" }, {}] });
  });
});

it("goes back over what the user said by themselves", () => {
  const q = (text: string, answer: string | null): InterviewTurn => ({
    question: { text, help: "", multiple: false, options: [] },
    answer: answer === null ? null : { choices: [], text: answer, skipped: false },
  });
  const note: InterviewTurn = { question: null, answer: { choices: [], text: "More", skipped: false } };
  expect(stepBack([q("A?", "a"), note, q("B?", null)])).toEqual([q("A?", null)]);
  expect(stepBack([q("A?", null)])).toEqual([]);
});

describe("changing the plan", () => {
  it("asks back when needed, then shows the changed plan, and applies it", async () => {
    await approveFirst();
    const asked = await changeAction(supabase, { action: "ask", text: "Something faster" }, ai(ask("On the line?")));
    expect(await view()).toMatchObject({ proposal: null, interview: { kind: "change", turns: [{ answer: { text: "Something faster" } }, {}] } });
    await changeAction(supabase, { action: "answer", revision: asked.interview!.revision, answer: yes }, ai(moreWords));
    const suggested = await view();
    expect(suggested).toMatchObject({ version: 1, plan: { brief: "" }, proposal: { brief: moreWords.brief, directions: [{ terms: ["cook", "chef", "line cook"] }] } });
    // Editing by hand now would be undone by applying.
    await expect(approvePlan(supabase, { plan: suggested.plan, version: 1 })).rejects.toMatchObject({ status: 409 });
    await changeAction(supabase, { action: "apply" }, ai());
    expect(await view()).toMatchObject({ version: 2, proposal: null, interview: null, plan: { brief: moreWords.brief } });
  });

  it("works on from the suggestion when it isn't right yet, and discarding changes nothing", async () => {
    await approveFirst();
    const before = (await view()).plan;
    const { interview } = await changeAction(supabase, { action: "ask", text: "Faster" }, ai(moreWords));
    const again = { ...moreWords, brief: "You want to cook fast.", edits: [{ op: "add_items", field: "dealbreakers", items: ["No nights"] }] };
    await changeAction(supabase, { action: "revise", revision: interview!.revision, text: "No nights" }, ai(again));
    expect((await view()).proposal).toMatchObject({ brief: again.brief, dealbreakers: ["No nights"], directions: [{ terms: ["cook", "chef", "line cook"] }] });
    await changeAction(supabase, { action: "discard" }, ai());
    expect(await view()).toMatchObject({ version: 1, plan: before, proposal: null, interview: null });
  });

  it("keeps the request when the AI fails", async () => {
    await approveFirst();
    const { interview, failed } = await changeAction(supabase, { action: "ask", text: "Faster" }, ai(""));
    expect(failed).toBe(true);
    await changeAction(supabase, { action: "next", revision: interview!.revision }, ai(moreWords));
    expect((await view()).proposal?.brief).toBe(moreWords.brief);
  });

  it("stops pointing out a new resume once it was looked at", async () => {
    await approveFirst();
    await setResume("Head Chef");
    expect((await view()).resumeChanged).toBe(true);
    expect(await changeAction(supabase, { action: "resume" }, ai(noChange))).toEqual({ interview: null, unchanged: true });
    expect((await view()).resumeChanged).toBe(false);

    await setResume("Baker");
    await changeAction(supabase, { action: "resume" }, ai(moreWords));
    await changeAction(supabase, { action: "discard" }, ai());
    expect(await view()).toMatchObject({ resumeChanged: false, version: 1 });
  });

  it("forgets an open change when an earlier version is brought back", async () => {
    await approveFirst();
    await changeAction(supabase, { action: "ask", text: "Faster" }, ai(moreWords));
    await restoreVersion(supabase, 1);
    expect(await view()).toMatchObject({ version: 2, proposal: null, interview: null });
  });

  it("needs an approved plan and a request", async () => {
    await expect(changeAction(supabase, { action: "ask", text: "x" }, ai())).rejects.toMatchObject({ status: 409 });
    await approveFirst();
    await expect(changeAction(supabase, { action: "ask", text: "  " }, ai())).rejects.toMatchObject({ status: 400 });
    await expect(changeAction(supabase, { action: "apply" }, ai())).rejects.toMatchObject({ status: 409 });
  });
});
