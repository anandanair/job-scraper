import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { getFullInitSql } from "@/lib/setup/schema";
import { approvePlan, getPlanView, preparePlanGate, restoreVersion } from "../service";
import { changeAction, interviewAction } from "./service";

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
const recap = (brief = "You want to bake.", missing: string[] = []) => ({ type: "recap", question: {}, recap: { brief, missing, clashes: [], companyMatters: true } });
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

  it("changes an earlier answer, finishes early, takes a correction and asks more", async () => {
    let { interview } = await start(ask("A?"));
    const act = async (action: string, over: object, ...answers: (object | string)[]) =>
      ({ interview } = await interviewAction(supabase, { action, revision: interview!.revision, ...over }, ai(...answers)));
    await act("answer", { answer: { skipped: true } }, ask("B?"));
    await act("change", { turn: 0, answer: { skipped: true } }); // the same: no AI call, nothing lost
    expect(interview?.turns).toMatchObject([{ answer: { skipped: true } }, { question: { text: "B?" }, answer: null }]);
    await act("answer", { answer: yes }, ask("C?"));
    await act("change", { turn: 0, answer: yes }, ask("D?"));
    expect(interview?.turns).toMatchObject([{ answer: { choices: ["Yes"] } }, { question: { text: "D?" }, answer: null }]);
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

  it("counts an answer that was picked but not sent when finishing", async () => {
    const { interview } = await start(ask("A?"));
    const done = await interviewAction(supabase, { action: "finish", revision: interview!.revision, answer: yes }, ai(recap()));
    expect(done.interview).toMatchObject({ turns: [{ answer: { choices: ["Yes"] } }], recap: { brief: "You want to bake." } });
  });

  it("asks about a subject that wasn't talked about", async () => {
    const { interview } = await start(recap("You want to bake.", ["Team size"]));
    const next = await interviewAction(supabase, { action: "more", revision: interview!.revision, topic: "Team size" }, ai(ask("How big?")));
    expect(next.interview?.turns).toMatchObject([{ answer: { text: "Please ask me about: Team size" } }, { question: { text: "How big?" } }]);
    expect(next.interview?.recap).toBeNull();
    // One picked subject, one question: the answer leads back to the recap, whatever the AI would like.
    const prompts: string[] = [];
    const llm = async ({ prompt }: { prompt: string }) => (prompts.push(prompt), JSON.stringify({ ...recap("You want a small team."), type: "question", question: ask("More?").question }));
    const back = await interviewAction(supabase, { action: "answer", revision: next.interview!.revision, answer: yes }, llm);
    expect(back.interview).toMatchObject({ recap: { brief: "You want a small team." } });
    expect(prompts).toHaveLength(1);
  });

  it("uses one AI call for someone who leaves while it's thinking and comes back", async () => {
    const { interview } = await start(ask("A?"));
    let answerNow: (text: string) => void = () => {};
    let asked = () => {};
    const thinking = new Promise<void>((resolve) => (asked = resolve));
    const slow = () => {
      asked();
      return new Promise<string>((resolve) => (answerNow = resolve));
    };
    const left = interviewAction(supabase, { action: "answer", revision: interview!.revision, answer: yes }, slow);
    await thinking;
    // The screen may still know an older revision.
    const back = interviewAction(supabase, { action: "next", revision: interview!.revision }, ai());
    await new Promise((resolve) => setTimeout(resolve, 50));
    answerNow(JSON.stringify(ask("B?")));
    expect(await back).toEqual(await left);
    // Afterwards it only shows where the conversation is.
    expect((await interviewAction(supabase, { action: "next", revision: 0 }, ai())).interview?.turns).toHaveLength(2);
  });

  it("stops planning even when the AI asked something after the screen was loaded", async () => {
    const { interview } = await start(ask("A?"));
    await interviewAction(supabase, { action: "answer", revision: interview!.revision, answer: yes }, ai(ask("B?")));
    await interviewAction(supabase, { action: "drop", revision: interview!.revision }, ai());
    expect((await view()).interview).toBeNull();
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

  it("changes an answer until there is a suggestion made from it", async () => {
    await approveFirst();
    let { interview } = await changeAction(supabase, { action: "ask", text: "Faster" }, ai(ask("A?")));
    ({ interview } = await changeAction(supabase, { action: "answer", revision: interview!.revision, answer: yes }, ai(ask("B?"))));
    const no = { choices: ["No"], text: "" };
    ({ interview } = await changeAction(supabase, { action: "change", revision: interview!.revision, turn: 1, answer: no }, ai(moreWords)));
    expect(interview?.turns).toMatchObject([{ question: null }, { answer: { choices: ["No"] } }]);
    await expect(changeAction(supabase, { action: "change", revision: interview!.revision, turn: 1, answer: yes }, ai())).rejects.toMatchObject({ status: 409 });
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
