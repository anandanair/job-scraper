/** Fired after a cover letter is written, saved or deleted, so open views can refresh. */
export const COVER_LETTER_CHANGED = "shortlisted:cover-letter-changed";

export interface CoverLetterChangedDetail {
  jobId: string;
  /** Latest letter text, or null when it was deleted. */
  content: string | null;
}

// Letters written or deleted in this browser session, so lists show the right state
// before the page's server data refreshes.
const overrides = new Map<string, boolean>();

export function coverLetterOverride(jobId: string): boolean | undefined {
  return overrides.get(jobId);
}

export function emitCoverLetterChanged(detail: CoverLetterChangedDetail) {
  if (typeof window === "undefined") return;
  overrides.set(detail.jobId, Boolean(detail.content));
  window.dispatchEvent(new CustomEvent<CoverLetterChangedDetail>(COVER_LETTER_CHANGED, { detail }));
}

/** Word count and rough reading time (200 words a minute). */
export function letterStats(text: string): { words: number; minutes: number } {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { words, minutes: Math.max(1, Math.round(words / 200)) };
}
