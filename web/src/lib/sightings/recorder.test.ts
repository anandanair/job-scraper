import { describe, expect, it } from "vitest";
import { isJudgedSkip } from "./codes";
import { settingsFingerprint } from "./fingerprint";
import { sightingKey, type PriorSighting } from "./prior";
import { SightingRecorder } from "./recorder";

const li = (listingId: string, query = "support engineer", title = `Job ${listingId}`) => ({
  listingId,
  source: "linkedin",
  query,
  title,
  company: "Acme",
});

function prior(rows: Partial<PriorSighting>[]): Map<string, PriorSighting> {
  const map = new Map<string, PriorSighting>();
  for (const r of rows) {
    const p: PriorSighting = {
      listingId: "x",
      source: "linkedin",
      query: "support engineer",
      stage: "skipped",
      skipReason: "seniority",
      settingsFp: "fp",
      ...r,
    };
    map.set(sightingKey(p.listingId, p.source, p.query), p);
  }
  return map;
}

describe("isJudgedSkip", () => {
  it("treats cap, read failures and site stops as not judged", () => {
    expect(isJudgedSkip("seniority")).toBe(true);
    expect(isJudgedSkip("daily_cap")).toBe(false);
    expect(isJudgedSkip("read_failed")).toBe(false);
    expect(isJudgedSkip("source_stopped")).toBe(false);
    expect(isJudgedSkip(null)).toBe(false);
  });
});

describe("SightingRecorder", () => {
  it("keeps one entry per (listing, source, search), the strongest decision winning", () => {
    const r = new SightingRecorder("fp");
    r.skip(li("1"), "low_title_match");
    r.saved(li("1"));
    r.skip(li("1"), "daily_cap");
    r.skip(li("1", "customer engineer"), "low_title_match");
    expect(r.all()).toHaveLength(2);
    expect(r.all().find((e) => e.query === "support engineer")?.stage).toBe("saved");
  });

  it("prefers a real skip reason over a not-judged one for the same key", () => {
    const r = new SightingRecorder("fp");
    r.skip(li("1"), "seniority");
    r.skip(li("1"), "daily_cap");
    expect(r.all()[0].skipReason).toBe("seniority");
  });

  it("summarizes per listing, per reason and per search", () => {
    const r = new SightingRecorder("fp");
    r.saved(li("1"));
    r.saved(li("1", "customer engineer"));
    r.known(li("2"), "job-2");
    r.skip(li("3", "support engineer", "Intern, Support"), "seniority", "Internship role not targeted");
    r.skip(li("4"), "daily_cap");
    r.remembered("linkedin", "5");
    const s = r.funnelSummary();
    expect(s.totals).toEqual({ seen: 5, saved: 1, known: 1, skipped: 2, remembered: 1 });
    expect(s.sources.linkedin.reasons.seniority).toEqual({ count: 1, examples: ["Intern, Support"] });
    expect(s.sources.linkedin.queries["customer engineer"]).toEqual({ seen: 1, saved: 1, known: 0, skipped: 0 });
    expect(s.sources.linkedin.queries["support engineer"].seen).toBe(4);
  });

  it("offers only real skips to the spot check, one per listing", () => {
    const r = new SightingRecorder("fp");
    r.skip(li("1"), "seniority");
    r.skip(li("1", "customer engineer"), "seniority");
    r.skip(li("2"), "daily_cap");
    r.saved(li("3"));
    expect(r.judgedSkips().map((e) => e.listingId)).toEqual(["1"]);
  });

  it("inserts new keys, updates re-judged skips and leaves repeats alone", () => {
    const r = new SightingRecorder("fp");
    r.setPrior(
      prior([
        { listingId: "1", stage: "saved", skipReason: null },
        { listingId: "2", stage: "skipped", skipReason: "daily_cap" },
        { listingId: "3", stage: "skipped", skipReason: "seniority" },
        { listingId: "4", stage: "skipped", skipReason: "seniority", settingsFp: "old" },
      ])
    );
    r.known(li("1"), "1"); // repeat
    r.saved(li("2")); // was capped, now saved
    r.skip(li("3"), "seniority"); // same decision, same settings
    r.skip(li("4"), "seniority"); // same decision, new settings
    r.saved(li("1", "customer engineer")); // known job, new search
    const { inserts, updates } = r.plannedWrites();
    expect(inserts.map((e) => `${e.listingId}:${e.query}`)).toEqual(["1:customer engineer"]);
    expect(updates.map((e) => e.listingId).sort()).toEqual(["2", "4"]);
  });

  it("remembers a skip only when every earlier row is a real skip under the same settings", () => {
    const r = new SightingRecorder("fp");
    r.setPrior(
      prior([
        { listingId: "1" },
        { listingId: "2", skipReason: "daily_cap" },
        { listingId: "3", settingsFp: "old" },
        { listingId: "4" },
        { listingId: "4", query: "customer engineer", stage: "known" },
      ])
    );
    expect(r.isRememberedSkip("linkedin", "1")).toBe(true);
    expect(r.isRememberedSkip("linkedin", "2")).toBe(false);
    expect(r.isRememberedSkip("linkedin", "3")).toBe(false);
    expect(r.isRememberedSkip("linkedin", "4")).toBe(false);
    expect(r.isRememberedSkip("linkedin", "9")).toBe(false);
    expect(r.isRememberedSkip("careers_future", "1")).toBe(false);
  });

  it("ignores listings without an id", () => {
    const r = new SightingRecorder("fp");
    r.saved({ listingId: "  ", source: "linkedin" });
    expect(r.all()).toHaveLength(0);
  });
});

describe("settingsFingerprint", () => {
  const base = {
    linkedinQueries: ["Support Engineer", "Customer Engineer"],
    sources: ["linkedin", "ats"],
    dreamJobProfile: { target_titles: [], target_seniorities: ["mid"], favorite_tech_stack: [], dealbreaker_tech_stack: ["php"] },
    resume: { name: "A", skills: ["SQL"] } as never,
  };

  it("ignores order, case and spacing", () => {
    const a = settingsFingerprint(base);
    const b = settingsFingerprint({
      ...base,
      linkedinQueries: [" customer engineer", "SUPPORT ENGINEER "],
      sources: ["ats", "linkedin"],
    });
    expect(a).toBe(b);
  });

  it("changes when a filter, search or the resume changes", () => {
    const a = settingsFingerprint(base);
    expect(settingsFingerprint({ ...base, linkedinQueries: ["Support Engineer"] })).not.toBe(a);
    expect(
      settingsFingerprint({ ...base, dreamJobProfile: { ...base.dreamJobProfile, dealbreaker_tech_stack: [] } })
    ).not.toBe(a);
    expect(settingsFingerprint({ ...base, resume: { name: "A", skills: ["SQL", "Go"] } as never })).not.toBe(a);
    expect(settingsFingerprint({ ...base, strictness: "strict" })).not.toBe(a);
  });
});
