import { enabledDirections, type SearchPlan } from "./types";

/** The kinds of work the user wants, as plain lines for a prompt: main goals first, with their brief. */
export function planWantedText(plan: SearchPlan): string {
  const dirs = enabledDirections(plan);
  const line = (d: (typeof dirs)[number]) => `- ${d.name} (search words: ${d.terms.join(", ")})`;
  const main = dirs.filter((d) => d.priority === "main").map(line);
  const fine = dirs.filter((d) => d.priority === "fine").map(line);
  return [
    main.length ? `Main goals:\n${main.join("\n")}` : "",
    fine.length ? `Fine for now:\n${fine.join("\n")}` : "",
    plan.brief ? `What they told us: "${plan.brief}"` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
