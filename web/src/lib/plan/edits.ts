import {
  JOB_TYPES,
  LIKE_TOPICS,
  LIKE_WEIGHTS,
  PLAN_LIMITS,
  PLAN_SENIORITIES,
  WORK_MODES,
  type DirectionPriority,
  type PlanLike,
  type SearchPlan,
} from "./types";
import { cleanList, cleanTerms, cleanText, record, sanitizePlan, slugId } from "./validate";

/** List fields an edit can add to or remove from. */
export const LIST_FIELDS = [
  "dealbreakers",
  "avoidWork",
  "avoidSkills",
  "blockedCompanies",
  "languages",
  "seniority",
  "jobTypes",
  "workModes",
] as const;
type ListField = (typeof LIST_FIELDS)[number];

const CHOICES: Partial<Record<ListField, readonly string[]>> = {
  seniority: PLAN_SENIORITIES,
  jobTypes: JOB_TYPES,
  workModes: WORK_MODES,
};

/** The part of the plan an edit touches, for keeping the user's own edits safe. */
export type PlanField = ListField | "directions" | "place" | "salaryFloor" | "workAuthorization" | "likes";

/** One small edit of a plan. Edits leave everything they don't name as it is. */
export type PlanEdit =
  | { op: "add_direction"; name: string; priority: DirectionPriority; terms: string[] }
  | { op: "remove_direction"; direction: string }
  | { op: "set_priority"; direction: string; priority: DirectionPriority }
  | { op: "switch_direction"; direction: string; on: boolean }
  | { op: "add_terms" | "remove_terms"; direction: string; terms: string[] }
  | { op: "add_items" | "remove_items"; field: ListField; items: string[] }
  | { op: "set_likes"; likes: PlanLike[] }
  | { op: "remove_likes"; items: string[] }
  | { op: "set_salary"; floor: SearchPlan["salaryFloor"] }
  | { op: "set_place" | "set_work_permission"; text: string };

const MAX_EDITS = 20;

const has = (items: string[], item: string) => items.some((i) => i.toLowerCase() === item.toLowerCase());

export function editField(edit: PlanEdit): PlanField {
  switch (edit.op) {
    case "add_items":
    case "remove_items":
      return edit.field;
    case "set_likes":
    case "remove_likes":
      return "likes";
    case "set_salary":
      return "salaryFloor";
    case "set_place":
      return "place";
    case "set_work_permission":
      return "workAuthorization";
    default:
      return "directions";
  }
}

/** Reads one edit from the AI's answer. Null when it isn't allowed or points at nothing. */
function readEdit(raw: unknown, plan: SearchPlan): PlanEdit | null {
  const c = record(raw);
  const given = cleanText(c.direction, 80).toLowerCase();
  const direction = plan.directions.find((d) => d.id === given || d.name.toLowerCase() === given)?.id ?? "";
  const priority = c.priority === "fine" ? "fine" : "main";
  switch (c.op) {
    case "add_direction": {
      const terms = cleanTerms(c.terms);
      const name = cleanText(c.name, 80) || terms[0];
      return name && terms.length ? { op: c.op, name, priority, terms } : null;
    }
    case "remove_direction":
      return direction ? { op: c.op, direction } : null;
    case "set_priority":
      return direction ? { op: c.op, direction, priority } : null;
    case "switch_direction":
      return direction ? { op: c.op, direction, on: c.on === true } : null;
    case "add_terms":
    case "remove_terms":
      return direction ? { op: c.op, direction, terms: cleanTerms(c.terms) } : null;
    case "add_items":
    case "remove_items": {
      const field = LIST_FIELDS.find((f) => f === c.field);
      if (!field) return null;
      const items = cleanList(c.items, undefined, 200);
      const choices = CHOICES[field];
      return { op: c.op, field, items: choices ? items.filter((i) => choices.includes(i)) : items };
    }
    case "set_likes": {
      const likes = sanitizePlan({ likes: Array.isArray(c.likes) ? c.likes : [] }).likes;
      return likes.length ? { op: c.op, likes: likes.map((l) => ({ ...l, guessed: false })) } : null;
    }
    case "remove_likes":
      return { op: c.op, items: cleanList(c.items) };
    case "set_salary":
      // An amount of 0 takes the limit away.
      if (Number(c.amount) === 0) return { op: c.op, floor: null };
      return (({ salaryFloor }) => (salaryFloor ? { op: "set_salary" as const, floor: salaryFloor } : null))(sanitizePlan({ salaryFloor: c }));
    case "set_place": {
      const text = cleanText(c.text);
      return text ? { op: c.op, text } : null;
    }
    case "set_work_permission":
      return { op: c.op, text: cleanText(c.text, 300) };
    default:
      return null;
  }
}

function applyEdit(plan: SearchPlan, edit: PlanEdit): SearchPlan {
  const change = (id: string, to: (d: SearchPlan["directions"][number]) => Partial<SearchPlan["directions"][number]>) => ({
    ...plan,
    directions: plan.directions.map((d) => (d.id === id ? { ...d, ...to(d) } : d)),
  });
  switch (edit.op) {
    case "add_direction": {
      const used = plan.directions.flatMap((d) => d.terms);
      const terms = edit.terms.filter((t) => !has(used, t));
      const exists = plan.directions.some((d) => d.id === slugId(edit.name));
      if (!terms.length || exists || plan.directions.length >= PLAN_LIMITS.directions) return plan;
      return {
        ...plan,
        directions: [...plan.directions, { id: slugId(edit.name), name: edit.name, priority: edit.priority, terms, enabled: true, reason: "", remoteTags: [] }],
      };
    }
    case "remove_direction":
      return { ...plan, directions: plan.directions.filter((d) => d.id !== edit.direction) };
    case "set_priority":
      return change(edit.direction, () => ({ priority: edit.priority }));
    case "switch_direction":
      return change(edit.direction, () => ({ enabled: edit.on }));
    case "add_terms":
      return change(edit.direction, (d) => ({ terms: [...d.terms, ...edit.terms.filter((t) => !has(d.terms, t))] }));
    case "remove_terms":
      return change(edit.direction, (d) => {
        const terms = d.terms.filter((t) => !has(edit.terms, t));
        // Removing every word would switch the direction off without saying so.
        return terms.length ? { terms } : {};
      });
    case "add_items":
    case "remove_items": {
      const had: string[] = edit.field === "workModes" ? plan.locations[0]?.workModes ?? [] : plan[edit.field];
      const next = edit.op === "add_items" ? [...had, ...edit.items] : had.filter((i) => !has(edit.items, i));
      return edit.field === "workModes"
        ? { ...plan, locations: plan.locations.map((l) => ({ ...l, workModes: next as typeof l.workModes })) }
        : { ...plan, [edit.field]: next };
    }
    case "set_likes": {
      const fresh = edit.likes.filter((l) => !plan.likes.some((p) => p.text.toLowerCase() === l.text.toLowerCase()));
      const kept = plan.likes.map((p) => {
        const to = edit.likes.find((l) => l.text.toLowerCase() === p.text.toLowerCase());
        return to ? { ...p, weight: to.weight, guessed: false } : p;
      });
      // New wishes go first: the list has a maximum, and guesses are the ones to lose.
      const all = [...fresh, ...kept];
      return { ...plan, likes: [...all.filter((l) => !l.guessed), ...all.filter((l) => l.guessed)] };
    }
    case "remove_likes":
      return { ...plan, likes: plan.likes.filter((l) => !has(edit.items, l.text)) };
    case "set_salary":
      return { ...plan, salaryFloor: edit.floor };
    case "set_place":
      if (has(plan.locations.map((l) => l.name), edit.text)) return plan;
      return { ...plan, locations: [{ name: edit.text, geoId: "", workModes: plan.locations[0]?.workModes ?? [] }] };
    case "set_work_permission":
      return { ...plan, workAuthorization: edit.text };
  }
}

/** Applies the AI's edits, leaving out ones that don't make sense or touch a protected part. */
export function applyPlanEdits(plan: SearchPlan, raw: unknown, isProtected: (field: PlanField) => boolean = () => false): SearchPlan {
  let next = plan;
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, MAX_EDITS)) {
    const edit = readEdit(item, next);
    if (edit && !isProtected(editField(edit))) next = applyEdit(next, edit);
  }
  return sanitizePlan(next);
}

const OPS = [
  "add_direction", "remove_direction", "set_priority", "switch_direction", "add_terms", "remove_terms", "add_items", "remove_items",
  "set_likes", "remove_likes", "set_salary", "set_place", "set_work_permission",
];

const EDIT_PROPERTIES = {
  op: { type: "string", enum: OPS },
  direction: { type: "string" },
  name: { type: "string" },
  priority: { type: "string", enum: ["main", "fine"] },
  on: { type: "boolean" },
  terms: { type: "array", items: { type: "string" } },
  field: { type: "string", enum: ["", ...LIST_FIELDS] },
  items: { type: "array", items: { type: "string" } },
  likes: {
    type: "array",
    items: {
      type: "object",
      properties: {
        text: { type: "string" },
        about: { type: "string", enum: [...LIKE_TOPICS] },
        weight: { type: "string", enum: [...LIKE_WEIGHTS] },
      },
      required: ["text", "about", "weight"],
      additionalProperties: false,
    },
  },
  amount: { type: "number" },
  currency: { type: "string" },
  period: { type: "string", enum: ["month", "year"] },
  text: { type: "string" },
};

export const EDITS_SCHEMA = {
  type: "array",
  items: { type: "object", properties: EDIT_PROPERTIES, required: Object.keys(EDIT_PROPERTIES), additionalProperties: false },
};

export const EDIT_RULES = `Each edit is one small change of the details:
- add_direction: "name" (2-4 words), "priority" ("main" for a main goal, "fine" for work that is fine for now), "terms" (4-8 plain job titles as employers write them, best first).
- remove_direction; set_priority ("priority"); switch_direction ("on"); add_terms and remove_terms ("terms"). All use "direction", the id from the plan.
- add_items, remove_items: "field" and "items". Fields: ${LIST_FIELDS.join(", ")}. For seniority use ${PLAN_SENIORITIES.join(", ")}; for jobTypes ${JOB_TYPES.join(", ")}; for workModes ${WORK_MODES.join(", ")}. A deal-breaker is a short phrase that can be checked in a job post, such as "No night shifts". "avoidWork" is for kinds of work they don't want, each 1-4 words, such as "Pre-sales" or "Telemarketing". When you add one, also remove the search words that mostly find that work, and add better ones when a direction has few left.
- set_likes: "likes" to add, or to give another weight. Each is one thing a job post or company page could show, 1-6 words. "weight" is "important" or "nice"; "about" is "skill" (used in the work), "company" (what the employer is like) or "job" (the rest). remove_likes: "items".
- set_salary: the lowest pay, with "amount", "currency" (three letters) and "period". Amount 0 takes the limit away.
- set_place: "text" is the city or country. set_work_permission: "text", for example "Need a visa sponsor".
Leave the fields an edit doesn't need empty ("", [], 0, false, "main", "month").
Never add a limit they didn't ask for. Something they'd like is a like, not a limit.`;

/** The plan as the AI sees it when it makes edits. */
export function planForEdits(plan: SearchPlan): string {
  const { directions, locations, jobTypes, seniority, salaryFloor, workAuthorization, languages, dealbreakers, avoidWork, avoidSkills, blockedCompanies, likes } = plan;
  return JSON.stringify(
    {
      directions: directions.map(({ id, name, priority, enabled, terms }) => ({ id, name, priority, on: enabled, terms })),
      place: locations[0]?.name ?? "",
      workModes: locations[0]?.workModes ?? [],
      jobTypes, seniority, salaryFloor, workAuthorization, languages, dealbreakers, avoidWork, avoidSkills, blockedCompanies,
      likes: likes.map(({ text, about, weight }) => ({ text, about, weight })),
    },
    null,
    1
  );
}
