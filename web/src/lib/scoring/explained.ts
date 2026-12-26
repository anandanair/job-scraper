import { RESUME_SUBSCORE_MAX, SORTER_WANT_MAX } from "@/lib/scoring";
import type { Job, ScoreBreakdown } from "@/types";

/** What screens show about a score, before and after the main AI has explained it. */

type Scored = Pick<Job, "score_breakdown">;

/** Scored by the sorter, and not explained yet. Older jobs got both at once. */
export const needsExplanation = (job: Scored): boolean => job.score_breakdown?.scored_by === "sorter" && !job.score_breakdown.explained_at;

const share = (points: number | undefined, max: number): number | null => (points === undefined ? null : points / max);

/** Short points for and against, from the sorter's answers. They cost nothing, so cards can show them. */
function sorterPoints(b: ScoreBreakdown): { good: string[]; weak: string[] } {
  const parts: { value: number | null; from: number; good: string; below: number; weak: string }[] = [
    { value: share(b.hard_skills_score, RESUME_SUBSCORE_MAX.hard_skills_score), from: 0.7, good: "You have most of the skills it asks for", below: 0.5, weak: "You have only part of the skills it asks for" },
    { value: share(b.experience_score, RESUME_SUBSCORE_MAX.experience_score), from: 0.7, good: "Your experience is close to what it asks for", below: 0.5, weak: "Your experience is only a partial match" },
    { value: share(b.want_direction_score, SORTER_WANT_MAX.want_direction_score), from: 0.8, good: "The kind of work you want", below: 0.6, weak: "The daily work is only partly what you want" },
    { value: share(b.seniority_score, RESUME_SUBSCORE_MAX.seniority_score), from: 0.8, good: "The right level for you", below: 0.5, weak: "The level isn't quite yours" },
    { value: share(b.want_setup_score, SORTER_WANT_MAX.want_setup_score), from: 1, good: "The work setup you want", below: 0.5, weak: "Not the work setup you want" },
  ];
  return {
    good: [
      ...parts.filter((p) => p.value !== null && p.value >= p.from).map((p) => p.good),
      ...(b.likes ?? []).filter((l) => l.status === "yes").map((l) => l.like),
    ],
    weak: parts.filter((p) => p.value !== null && p.value < p.below).map((p) => p.weak),
  };
}

/** Why the job suits this person: the main AI's reasons, the skills that match, or the sorter's points. */
export function reasonsFor(job: Scored): string[] {
  const b = job.score_breakdown;
  if (!b) return [];
  if (b.key_strengths?.length) return b.key_strengths;
  return b.matched_skills?.length ? b.matched_skills : needsExplanation(job) ? sorterPoints(b).good : [];
}

/** What is missing or weak. */
export function reasonsAgainst(job: Scored): string[] {
  const b = job.score_breakdown;
  if (!b) return [];
  return b.skill_gaps?.length ? b.skill_gaps : needsExplanation(job) ? sorterPoints(b).weak : [];
}
