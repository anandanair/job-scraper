import { describe, expect, it } from "vitest";
import type { Job, JobLimitCheck } from "@/types";
import { leavesText, limitDisagreement, maybeDaysLeft, movedReason } from "./maybe";

const now = Date.parse("2026-12-26T12:00:00Z");
const job = (values: Partial<Job>, limits: JobLimitCheck[] = [], explained = true) =>
  ({
    job_state: "maybe",
    score_breakdown: { scored_by: "sorter", explained_at: explained ? "2026-12-26" : undefined, matched_skills: [], skill_gaps: [], limits },
    ...values,
  }) as unknown as Job;

describe("when a job leaves Maybe", () => {
  it("counts from when it was found, or from when the user moved it", () => {
    expect(maybeDaysLeft(job({ scraped_at: "2026-12-21T12:00:00Z" }), now)).toBe(9);
    expect(maybeDaysLeft(job({ scraped_at: "2026-10-01T12:00:00Z", maybe_since: "2026-12-26T12:00:00Z" }), now)).toBe(14);
  });
  it("says it in words", () => {
    expect(leavesText(job({ scraped_at: "2026-12-13T12:00:00Z" }), now)).toBe("Leaves in 1 day");
    expect(leavesText(job({ scraped_at: "2026-12-01T12:00:00Z" }), now)).toBe("Leaves today");
  });
});

describe("when the two AIs disagree about a limit", () => {
  const sorterOnly: JobLimitCheck = { limit: "Night shifts", status: "unclear", quote: null, sorter: "broken" };
  const mainOnly: JobLimitCheck = { limit: "Night shifts", status: "broken", quote: "Nights every week", sorter: "fine" };

  it("offers the list when the main AI found no line for it", () => {
    expect(limitDisagreement(job({}, [sorterOnly]))).toEqual({ limit: "Night shifts", moveTo: "list" });
  });
  it("offers Maybe when only the main AI saw it", () => {
    expect(limitDisagreement(job({ job_state: "new" }, [mainOnly]))).toEqual({ limit: "Night shifts", moveTo: "maybe" });
    expect(movedReason(job({ job_state: "new" }, [mainOnly]))).toBe("Breaks: Night shifts");
  });
  it("says nothing when they agree, before the explanation, or when another limit is broken", () => {
    const agreed: JobLimitCheck = { ...mainOnly, sorter: "broken" };
    expect(limitDisagreement(job({}, [agreed]))).toBeNull();
    expect(limitDisagreement(job({ job_state: "new" }, [agreed]))).toBeNull();
    expect(limitDisagreement(job({ job_state: "new" }, [sorterOnly]))).toBeNull();
    expect(limitDisagreement(job({}, [sorterOnly], false))).toBeNull();
    expect(limitDisagreement(job({}, [sorterOnly, { ...mainOnly, limit: "Travel" }]))).toBeNull();
  });
  it("says nothing about a job the user already moved", () => {
    expect(limitDisagreement(job({ job_state: "new", moved_to_list_at: "2026-12-26" }, [mainOnly]))).toBeNull();
    expect(limitDisagreement(job({ maybe_since: "2026-12-26" }, [sorterOnly]))).toBeNull();
  });
});
