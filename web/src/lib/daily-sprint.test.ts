import { describe, expect, it } from "vitest";
import {
  buildResumePdfFilename,
  clampDailyApplyGoal,
  classifyAtsEffort,
  diffDateKeys,
  getDayBoundsUtc,
  getIsoWeekKey,
  getLocalDateKey,
  rankSprintJobs,
  sanitizePdfFilename,
  sanitizeScreeningVault,
  shiftDateKey,
} from "./daily-sprint";
import type { Job } from "@/types";

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    job_id: "job-1",
    company: "Acme Corp",
    job_title: "Senior Software Engineer",
    level: "Senior",
    location: "Singapore",
    description: "Build distributed systems.",
    status: "new",
    is_active: true,
    application_date: "",
    scraped_at: "2026-12-16T10:00:00.000Z",
    last_checked: "2026-12-16T10:00:00.000Z",
    job_state: "new",
    resume_score_stage: "initial",
    is_interested: null,
    provider: "linkedin",
    resume_score: 80,
    total_score: 80,
    ...overrides,
  };
}

describe("clampDailyApplyGoal", () => {
  it("defaults invalid inputs to 3 and clamps out-of-bounds values", () => {
    expect(clampDailyApplyGoal(undefined)).toBe(3);
    expect(clampDailyApplyGoal("abc")).toBe(3);
    expect(clampDailyApplyGoal(0)).toBe(1);
    expect(clampDailyApplyGoal(-5)).toBe(1);
    expect(clampDailyApplyGoal(50)).toBe(20);
    expect(clampDailyApplyGoal("7")).toBe(7);
  });
});

describe("timezone date helpers", () => {
  it("computes local date keys and DST-safe shifts", () => {
    // 2026-12-16 17:30 UTC = 2026-12-17 01:30 in Asia/Singapore (+08:00)
    const utcDate = new Date("2026-12-16T17:30:00.000Z");
    expect(getLocalDateKey(utcDate, "Asia/Singapore")).toBe("2026-12-17");
    expect(getLocalDateKey(utcDate, "UTC")).toBe("2026-12-16");

    expect(shiftDateKey("2026-12-17", -1)).toBe("2026-12-16");
    expect(shiftDateKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDateKeys("2026-12-15", "2026-12-17")).toBe(2);
    expect(diffDateKeys("2026-02-28", "2026-03-01")).toBe(1);
    expect(getIsoWeekKey("2026-12-17")).toBe("2026-W51");
  });

  it("computes exact UTC bounds for a local Singapore day", () => {
    const bounds = getDayBoundsUtc("2026-12-17", "Asia/Singapore");
    expect(bounds.startIso).toBe("2026-12-16T16:00:00.000Z");
    expect(bounds.endIso).toBe("2026-12-17T16:00:00.000Z");
  });
});

describe("classifyAtsEffort", () => {
  it("detects fast ATS, Workday long forms, and LinkedIn quick apply", () => {
    expect(classifyAtsEffort("https://boards.greenhouse.io/stripe/jobs/123", "ats").tier).toBe("fast");
    expect(classifyAtsEffort("https://jobs.lever.co/openai/abc", "ats").tier).toBe("fast");
    expect(classifyAtsEffort("https://jobs.ashbyhq.com/linear/xyz", "ats").tier).toBe("fast");
    expect(classifyAtsEffort("https://company.wd5.myworkdayjobs.com/en-US/jobs", "linkedin").tier).toBe("long");
    expect(classifyAtsEffort("https://www.linkedin.com/jobs/view/123", "linkedin").tier).toBe("fast");
    expect(classifyAtsEffort("https://careers.example.com/apply", "careers_future").tier).toBe("standard");
  });
});

describe("rankSprintJobs", () => {
  const now = new Date("2026-12-17T08:00:00.000Z");

  it("excludes uninterested and future-snoozed jobs while keeping expired snoozes", () => {
    const jobs = [
      makeJob({ job_id: "pass", is_interested: false }),
      makeJob({ job_id: "snoozed", snoozed_until: "2026-12-20T00:00:00.000Z" }),
      makeJob({ job_id: "unsnoozed", snoozed_until: "2026-12-17T07:00:00.000Z" }),
      makeJob({ job_id: "active" }),
    ];
    const ranked = rankSprintJobs(jobs, now);
    expect(ranked.map((j) => j.job_id)).toEqual(["unsnoozed", "active"]);
  });

  it("prioritizes tailored fast wins, fresh drops, and demotes recently surfaced cards", () => {
    const jobs = [
      makeJob({
        job_id: "recently-skipped",
        total_score: 95,
        scraped_at: "2026-12-10T00:00:00.000Z",
        last_surfaced_at: "2026-12-17T06:00:00.000Z",
      }),
      makeJob({
        job_id: "fresh-drop",
        total_score: 82,
        scraped_at: "2026-12-17T02:00:00.000Z",
      }),
      makeJob({
        job_id: "tailored-fast",
        total_score: 78,
        customized_resume_id: "resume-uuid-1",
        application_url: "https://boards.greenhouse.io/acme/jobs/1",
        scraped_at: "2026-12-14T00:00:00.000Z",
      }),
      makeJob({
        job_id: "dream-pick",
        is_interested: true,
        dream_score: 88,
        total_score: 85,
        scraped_at: "2026-12-14T00:00:00.000Z",
      }),
    ];

    const ranked = rankSprintJobs(jobs, now);
    expect(ranked[0].job_id).toBe("tailored-fast");
    expect(ranked[1].job_id).toBe("fresh-drop");
    expect(ranked[2].job_id).toBe("dream-pick");
    expect(ranked[3].job_id).toBe("recently-skipped");
  });
});

describe("filenames and screening vault sanitization", () => {
  it("builds safe ASCII PDF filenames", () => {
    expect(buildResumePdfFilename("Anand Nair", "Stripe, Inc.", "Senior Software Engineer (Backend)")).toBe(
      "Anand_Nair_Stripe_Inc_Senior_Software_Engineer_Backend.pdf",
    );
    expect(sanitizePdfFilename("../../../evil.exe")).toBe("evil_exe.pdf");
  });

  it("sanitizes screening vault snippets", () => {
    const cleaned = sanitizeScreeningVault({
      work_authorization: "  Citizen  ",
      custom_snippets: [
        { id: "", label: " Why remote ", value: " Focused deep work " },
        { label: "", value: "ignored" },
      ],
    });
    expect(cleaned.work_authorization).toBe("Citizen");
    expect(cleaned.custom_snippets).toEqual([
      { id: "snippet_1", label: "Why remote", value: "Focused deep work" },
    ]);
  });
});
