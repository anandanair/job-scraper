import { describe, expect, it } from "vitest";
import type { Job } from "@/types";
import { changeCounts, listOf } from "./lists";

const now = Date.parse("2026-12-26T12:00:00Z");
const job = (more: Partial<Job> = {}) => ({ job_id: "1", job_state: "new", status: "new", is_interested: null, scraped_at: "2026-12-26T10:00:00Z", ...more }) as Job;
const counts = { matchesCount: 5, interestedCount: 2, readyCount: 1, maybeCount: 3, matchesTodayCount: 1 };

describe("the list a job is on", () => {
  it("is exactly one, and none after passing or applying", () => {
    expect(listOf(job())).toBe("matches");
    expect(listOf(job({ is_interested: true }))).toBe("interested");
    expect(listOf(job({ job_state: "maybe" }))).toBe("maybe");
    expect(listOf(job({ is_interested: false }))).toBeNull();
    expect(listOf(job({ is_interested: true, status: "applied" }))).toBeNull();
    // A resume alone isn't a decision.
    expect(listOf(job({ customized_resume_id: "r" }))).toBe("matches");
  });
});

describe("the numbers on the tabs", () => {
  it("follow a job, there and back", () => {
    const liked = changeCounts(counts, job(), job({ is_interested: true }), now);
    expect(liked).toEqual({ matchesCount: 4, interestedCount: 3, readyCount: 1, maybeCount: 3, matchesTodayCount: 0 });
    expect(changeCounts(liked, job({ is_interested: true }), job(), now)).toEqual(counts);
  });
  it("count a finished resume, and a job that left", () => {
    const ready = job({ is_interested: true, customized_resume_id: "r" });
    expect(changeCounts(counts, job({ is_interested: true }), ready, now).readyCount).toBe(2);
    expect(changeCounts(counts, ready, { ...ready, status: "applied" }, now)).toMatchObject({ interestedCount: 1, readyCount: 0, matchesCount: 5 });
  });
});
