import { describe, expect, it } from "vitest";
import { triageLinkedInCandidates } from "@/lib/scraper/linkedin-triage";
import { linkedInJobUrl, recordTriage, recordWinners } from "./funnel-record";
import { SightingRecorder } from "./recorder";

describe("recordTriage + recordWinners (shared hybrid triage)", () => {
  it("records known jobs per search, triage rejections with codes, and winner outcomes", async () => {
    const triage = await triageLinkedInCandidates({
      batches: [
        {
          query: "support engineer",
          queryIndex: 0,
          candidates: [
            { job_id: "1", job_title: "Support Engineer", company: "Acme" },
            { job_id: "2", job_title: "Technical Support Engineer", company: "Beta" },
            { job_id: "3", job_title: "Support Engineer Intern", company: "Gamma" },
            { job_id: "4", job_title: "Support Engineer", company: "Blocked Co" },
            { job_id: "5", job_title: "Application Support Engineer", company: "Delta" },
          ],
        },
        { query: "customer engineer", queryIndex: 1, candidates: [{ job_id: "1", job_title: "Support Engineer", company: "Acme" }] },
      ],
      queries: ["support engineer", "customer engineer"],
      existingIds: new Set(["1"]),
      companyTitleKeys: new Set(),
      dreamJobProfile: {
        target_titles: [],
        target_seniorities: [],
        workplace_models: [],
        favorite_tech_stack: [],
        dealbreaker_tech_stack: [],
        blacklisted_companies: ["blocked co"],
      },
      useLlmTriage: false,
    });

    const recorder = new SightingRecorder("fp");
    recordTriage(recorder, "linkedin", triage, linkedInJobUrl);
    const winnerIds = triage.winners.map((w) => w.job_id);
    expect(winnerIds).toEqual(expect.arrayContaining(["2", "5"]));
    recordWinners(
      recorder,
      "linkedin",
      triage.winners,
      { saved: new Set([winnerIds[0]]), failed: new Set([winnerIds[1]]), stopped: false },
      linkedInJobUrl
    );

    const byId = (id: string) => recorder.all().filter((e) => e.listingId === id);
    expect(byId("1").map((e) => [e.query, e.stage, e.matchedJobId])).toEqual([
      ["support engineer", "known", "1"],
      ["customer engineer", "known", "1"],
    ]);
    expect(byId("3")[0]).toMatchObject({ stage: "skipped", skipReason: "seniority" });
    expect(byId("4")[0]).toMatchObject({ stage: "skipped", skipReason: "blocked_company", url: linkedInJobUrl("4") });
    expect(byId(winnerIds[0])[0].stage).toBe("saved");
    expect(byId(winnerIds[1])[0].skipReason).toBe("read_failed");

    const summary = recorder.funnelSummary().sources.linkedin;
    expect(summary.known).toBe(1);
    expect(summary.reasons.seniority?.count).toBe(1);
  });

  it("marks unreached winners as daily cap, or source stopped when the site stopped us", () => {
    const winner = {
      job_id: "9",
      job_title: "Support Engineer",
      company: "Acme",
      matchedQueries: ["support engineer"],
      bestQueryIndex: 0,
      bestSearchRank: 0,
      deterministicScore: 80,
      finalScore: 80,
      passed: true,
      reason: "ok",
    };
    const capped = new SightingRecorder("fp");
    recordWinners(capped, "linkedin", [winner], { saved: new Set(), failed: new Set(), stopped: false }, linkedInJobUrl);
    expect(capped.all()[0].skipReason).toBe("daily_cap");
    const stopped = new SightingRecorder("fp");
    recordWinners(stopped, "linkedin", [winner], { saved: new Set(), failed: new Set(), stopped: true }, linkedInJobUrl);
    expect(stopped.all()[0].skipReason).toBe("source_stopped");
  });
});

describe("remembered skips", () => {
  it("leaves out listings skipped before under the same settings and counts them", async () => {
    const recorder = new SightingRecorder("fp");
    recorder.setPrior(
      new Map([
        [
          "linkedin\u00007\u0000support engineer",
          { listingId: "7", source: "linkedin", query: "support engineer", stage: "skipped", skipReason: "seniority", settingsFp: "fp" },
        ],
      ])
    );
    const triage = await triageLinkedInCandidates({
      batches: [
        {
          query: "support engineer",
          queryIndex: 0,
          candidates: [
            { job_id: "7", job_title: "Support Engineer Intern", company: "Acme" },
            { job_id: "8", job_title: "Support Engineer", company: "Beta" },
          ],
        },
      ],
      queries: ["support engineer"],
      existingIds: new Set(),
      companyTitleKeys: new Set(),
      useLlmTriage: false,
      isRememberedSkip: (id) => recorder.isRememberedSkip("linkedin", id),
    });
    expect(triage.rememberedSkipIds).toEqual(["7"]);
    expect(triage.allTriaged.map((c) => c.job_id)).toEqual(["8"]);
    recordTriage(recorder, "linkedin", triage, linkedInJobUrl);
    expect(recorder.funnelSummary().sources.linkedin.remembered).toBe(1);
    expect(recorder.all().some((e) => e.listingId === "7")).toBe(false);
  });
});
