import { isSkipReason } from "./codes";
import type { SightingEntry } from "./recorder";

/** Columns the skipped-job list and "Check this job" read. */
export const SIGHTING_ROW_COLUMNS =
  "id, run_id, listing_id, source, query, title, company, location, url, stage, skip_reason, skip_detail, matched_job_id, triage_score, check_score, checked_at, checked_by, seen_at";

export interface SightingRow {
  id: string;
  run_id: string | null;
  listing_id: string;
  source: string;
  query: string;
  title: string | null;
  company: string | null;
  location: string | null;
  url: string | null;
  stage: string;
  skip_reason: string | null;
  skip_detail: string | null;
  matched_job_id: string | null;
  triage_score: number | null;
  check_score: number | null;
  checked_at: string | null;
  checked_by: string | null;
  seen_at: string;
}

export function entryFromRow(row: SightingRow): SightingEntry {
  return {
    listingId: row.listing_id,
    source: row.source,
    query: row.query ?? "",
    title: row.title,
    company: row.company,
    location: row.location,
    url: row.url,
    stage: row.stage === "saved" || row.stage === "known" ? row.stage : "skipped",
    skipReason: isSkipReason(row.skip_reason) ? row.skip_reason : null,
    skipDetail: row.skip_detail,
    matchedJobId: row.matched_job_id,
    triageScore: row.triage_score,
  };
}
