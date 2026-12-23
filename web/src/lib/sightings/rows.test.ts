import { describe, expect, it } from "vitest";
import { entryFromRow, type SightingRow } from "./rows";

describe("entryFromRow", () => {
  it("maps a stored sighting back to a recorder entry", () => {
    const row = {
      id: "s1",
      run_id: null,
      listing_id: "42",
      source: "linkedin",
      query: "dev",
      title: "Dev",
      company: "Acme",
      location: null,
      url: null,
      stage: "skipped",
      skip_reason: "bogus",
      skip_detail: null,
      matched_job_id: null,
      triage_score: 12,
      check_score: null,
      checked_at: null,
      checked_by: null,
      seen_at: "2026-12-21T00:00:00Z",
    } satisfies SightingRow;
    expect(entryFromRow(row)).toMatchObject({ listingId: "42", source: "linkedin", stage: "skipped", skipReason: null, triageScore: 12 });
    expect(entryFromRow({ ...row, skip_reason: "seniority" }).skipReason).toBe("seniority");
  });
});
