import type { SuggestionLLM } from "@/lib/setup/searchSuggestions";
import { briefChanged, changedParts, needsSync } from "./changed";
import { diffPlans } from "./diff";
import { applyPlanEdits, EDIT_RULES, EDITS_SCHEMA, planForEdits, type PlanField } from "./edits";
import { parseJson } from "./interview/engine";
import { BRIEF_RULES } from "./interview/prompt";
import { preparePlan } from "./prepare";
import { PLAN_LIMITS, type SearchPlan } from "./types";
import { cleanBlock, cleanList } from "./validate";

const SYNC_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    brief: { type: "string" },
    edits: EDITS_SCHEMA,
    clashes: { type: "array", items: { type: "string" } },
  },
  required: ["brief", "edits", "clashes"],
  additionalProperties: false,
};

function buildSyncPrompt(before: SearchPlan, after: SearchPlan, editedBrief: boolean, editedParts: PlanField[]): string {
  const theirEdits = diffPlans(before, after).flatMap((s) => s.items.map((i) => `- ${s.title}, ${i.kind}: ${i.text}`));
  return `Someone edited their job search plan by hand. The plan has a brief and details that must say the same. Make the other part follow their edits, changing as little as possible. They may work in any occupation, in any country.

--- THE BRIEF ${editedBrief ? "(edited by them just now: leave it exactly as it is)" : ""} ---
${after.brief}
--- END ---
${editedBrief ? `\n--- THE BRIEF BEFORE THEIR EDIT ---\n${before.brief || "(empty)"}\n--- END ---\n` : ""}
--- THE DETAILS ${editedParts.length ? "(with their edits)" : ""} ---
${planForEdits(after)}
--- END ---
${theirEdits.length ? `\n--- WHAT THEY CHANGED IN THE DETAILS ---\n${theirEdits.join("\n")}\n--- END ---\n` : ""}
${
  editedBrief
    ? `- "edits": only the details that what they changed in the brief calls for. An empty list is a good answer.${editedParts.length ? ` Don't touch what they edited themselves: ${editedParts.join(", ")}.` : ""}
- "brief": "".`
    : `- "brief": the whole brief with only the sentences changed that their edits make wrong or incomplete. Keep all other sentences word for word, and the same language. A small edit the brief doesn't need, such as one more nice-to-have, can leave it as it is.
- "edits": an empty list.`
}
- "clashes": where the brief and the details still say different things after this, each one short sentence to them. Usually empty.

${editedBrief ? EDIT_RULES : BRIEF_RULES}

Return only JSON.`;
}

/**
 * Makes the brief follow edited details, or the details an edited brief. What the user edited is
 * never changed: when both were, the AI only touches details they left alone and names what
 * still doesn't agree. Throws when the AI gives nothing usable.
 */
export async function syncPlan(before: SearchPlan, after: SearchPlan, llm: SuggestionLLM): Promise<{ plan: SearchPlan; clashes: string[] }> {
  if (!needsSync(before, after)) return { plan: after, clashes: [] };
  const editedBrief = briefChanged(before, after);
  const editedParts = changedParts(before, after);
  const answer = parseJson(
    await llm({
      prompt: buildSyncPrompt(before, after, editedBrief, editedParts),
      systemPrompt: "You keep a job search plan consistent. Output strict, valid JSON.",
      jsonMode: true,
      jsonSchema: SYNC_SCHEMA,
      reasoningEffort: "low", // thinking models keep their default temperature
      maxTokens: 4000,
      timeoutMs: 60_000,
    })
  );
  const brief = cleanBlock(answer?.brief, PLAN_LIMITS.brief);
  if (!answer || (editedBrief ? !Array.isArray(answer.edits) : !brief)) throw new Error("The AI's answer couldn't be read.");
  const clashes = cleanList(answer.clashes, 4, 300);
  if (!editedBrief) return { plan: { ...after, brief }, clashes };
  return { plan: preparePlan(applyPlanEdits(after, answer.edits, (field) => editedParts.includes(field))), clashes };
}
