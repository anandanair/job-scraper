import { afterEach, describe, expect, it, vi } from "vitest";
import { SightingRecorder } from "../sightings/recorder";
import { fetchGreenhouseCompanyJobs, keywordMatch, scrapeTargetCompanies } from "./ats-boards";
import { fetchRemoteOkJobs } from "./remote-feeds";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("keywordMatch", () => {
  it("returns the search that matched, or why not", () => {
    expect(keywordMatch("Senior Backend Engineer", ["frontend engineer", "backend engineer"])).toEqual({
      ok: true,
      query: "backend engineer",
    });
    expect(keywordMatch("Registered Nurse", ["backend engineer"])).toEqual({ ok: false, reason: "non_tech" });
    expect(keywordMatch("Product Designer", ["backend engineer"])).toEqual({ ok: false, reason: "keyword_mismatch" });
    expect(keywordMatch("Anything", [])).toEqual({ ok: true, query: "" });
  });
});

describe("scrapeTargetCompanies sightings", () => {
  it("records keyword skips, known jobs, saved jobs and the daily cap", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          jobs: [
            { id: 1, title: "Backend Engineer", content: "<p>Build APIs</p>", location: { name: "Remote" } },
            { id: 2, title: "Backend Engineer II", content: "<p>More APIs</p>", location: { name: "Remote" } },
            { id: 3, title: "Office Operations Lead", content: "<p>Office</p>" },
            { id: 4, title: "Product Designer", content: "<p>Design</p>" },
            { id: 5, title: "Staff Backend Engineer", content: "<p>Scale</p>" },
          ],
        })
      )
    );
    const recorder = new SightingRecorder("fp");
    const jobs = await scrapeTargetCompanies(
      ["acme"],
      ["backend engineer"],
      1,
      { existingIds: new Set(["gh_acme_5"]), companyTitleKeys: new Set() },
      recorder
    );
    expect(jobs.map((j) => j.job_id)).toEqual(["gh_acme_1"]);
    const stage = (id: string) => recorder.all().find((e) => e.listingId === id);
    expect(stage("gh_acme_1")).toMatchObject({ stage: "saved", source: "greenhouse", query: "backend engineer" });
    expect(stage("gh_acme_2")).toMatchObject({ stage: "skipped", skipReason: "daily_cap" });
    expect(stage("gh_acme_3")).toMatchObject({ stage: "skipped", skipReason: "non_tech" });
    expect(stage("gh_acme_4")).toMatchObject({ stage: "skipped", skipReason: "keyword_mismatch" });
    expect(stage("gh_acme_5")).toMatchObject({ stage: "known", matchedJobId: "gh_acme_5" });
  });
});

describe("Greenhouse descriptions", () => {
  it("have no HTML tags left, though Greenhouse sends them escaped", async () => {
    const content = "&lt;h2&gt;Who we are&lt;/h2&gt;&lt;p&gt;Nurses &amp;amp; carers&lt;/p&gt;";
    vi.stubGlobal("fetch", vi.fn(async () => json({ jobs: [{ id: 1, title: "Ward Nurse", content }] })));
    const [job] = await fetchGreenhouseCompanyJobs("acme");
    expect(job.description).toBe("## Who we are\n\nNurses & carers");
  });
});

describe("fetchRemoteOkJobs sightings", () => {
  it("records non-tech, non-role, low-relevance, known, saved and capped listings", async () => {
    const feed = [
      { legal: "notice" },
      { id: 1, position: "Senior Backend Engineer", company: "A", tags: ["backend"] },
      { id: 2, position: "Backend Engineer", company: "B", tags: [] },
      { id: 3, position: "Registered Nurse", company: "C" },
      { id: 4, position: "Office Manager", company: "D" },
      { id: 5, position: "QA Tester", company: "E" },
      { id: 6, position: "Backend Developer", company: "F" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => json(feed)));
    const recorder = new SightingRecorder("fp");
    const jobs = await fetchRemoteOkJobs(
      ["backend engineer"],
      1,
      [],
      { existingIds: new Set(["remoteok_6"]), companyTitleKeys: new Set() },
      recorder
    );
    expect(jobs).toHaveLength(1);
    const reason = (id: number) => recorder.all().find((e) => e.listingId === `remoteok_${id}`);
    expect(reason(1)?.stage === "saved" || reason(2)?.stage === "saved").toBe(true);
    expect([reason(1)?.skipReason, reason(2)?.skipReason]).toContain("daily_cap");
    expect(reason(3)?.skipReason).toBe("non_tech");
    expect(reason(4)?.skipReason).toBe("keyword_mismatch");
    expect(reason(5)?.skipReason).toBe("low_title_match");
    expect(reason(6)).toMatchObject({ stage: "known", matchedJobId: "remoteok_6" });
  });
});
