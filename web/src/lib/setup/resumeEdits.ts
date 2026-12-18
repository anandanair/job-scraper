import type { Resume } from "@/types";

export interface ResumeEditCounts {
  hidden: number;
  pinned: number;
  notes: number;
}

type Flagged = { hidden?: boolean; pinned?: boolean; context_notes?: string | null };

/** Edits made in Resume Studio that a re-upload would wipe (hidden/pinned items, AI-only notes). */
export function countResumeEdits(resume: Partial<Resume> | null | undefined): ResumeEditCounts {
  const items: Flagged[] = [
    ...((resume?.experience as Flagged[]) || []),
    ...((resume?.projects as Flagged[]) || []),
    ...((resume?.education as Flagged[]) || []),
    ...((resume?.certifications as Flagged[]) || []),
    ...((resume?.custom_sections || []).flatMap((cs) =>
      cs && cs.layout === "entries" ? ((cs.entries as Flagged[]) || []) : []
    )),
  ].filter(Boolean);
  return {
    hidden: items.filter((i) => i.hidden).length + (resume?.hidden_sections?.length || 0),
    pinned: items.filter((i) => i.pinned).length,
    notes: items.filter((i) => typeof i.context_notes === "string" && i.context_notes.trim()).length,
  };
}

/** "3 hidden items, 2 notes" — empty when there's nothing to lose. */
export function describeResumeEdits(counts: ResumeEditCounts): string {
  const parts = [
    counts.hidden ? `${counts.hidden} hidden ${counts.hidden === 1 ? "item" : "items"}` : "",
    counts.pinned ? `${counts.pinned} pinned ${counts.pinned === 1 ? "item" : "items"}` : "",
    counts.notes ? `${counts.notes} ${counts.notes === 1 ? "note" : "notes"}` : "",
  ].filter(Boolean);
  return parts.join(", ");
}
