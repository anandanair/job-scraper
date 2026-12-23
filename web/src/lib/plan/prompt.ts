import { enabledDirections, type SearchPlan } from "./types";

/** The kinds of work the user wants, as plain lines for a prompt: main goals first, with their own words. */
export function planWantedText(plan: SearchPlan): string {
  const dirs = enabledDirections(plan);
  const line = (d: (typeof dirs)[number]) => `- ${d.name} (search words: ${d.terms.join(", ")})`;
  const main = dirs.filter((d) => d.priority === "main").map(line);
  const fine = dirs.filter((d) => d.priority === "fine").map(line);
  return [
    main.length ? `Main goals:\n${main.join("\n")}` : "",
    fine.length ? `Fine for now:\n${fine.join("\n")}` : "",
    plan.ownWords ? `In their own words: "${plan.ownWords}"` : "",
    plan.notes ? `Their notes: "${plan.notes}"` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
