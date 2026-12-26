import { enabledDirections, type SearchPlan } from "./types";

/** Every search word of the switched-on directions: main goals first, no repeats. */
export function planTerms(plan: SearchPlan): string[] {
  const seen = new Set<string>();
  const dirs = enabledDirections(plan);
  return [...dirs.filter((d) => d.priority === "main"), ...dirs.filter((d) => d.priority === "fine")]
    .flatMap((d) => d.terms)
    .filter((t) => !seen.has(t.toLowerCase()) && Boolean(seen.add(t.toLowerCase())));
}

/** Which direction each search word (lowercase) belongs to. The first direction that has it wins. */
export function termDirections(plan: SearchPlan): Map<string, string> {
  const map = new Map<string, string>();
  const dirs = enabledDirections(plan);
  for (const d of [...dirs.filter((x) => x.priority === "main"), ...dirs.filter((x) => x.priority === "fine")]) {
    for (const t of d.terms) if (!map.has(t.toLowerCase())) map.set(t.toLowerCase(), d.id);
  }
  return map;
}
