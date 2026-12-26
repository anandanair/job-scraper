import { JOB_TYPE_LABELS, SENIORITY_LABELS, SOURCE_NAMES, WORK_MODE_LABELS } from "./labels";
import type { LikeWeight, PlanDirection, PlanLike, PlanSalaryFloor, SearchPlan } from "./types";

/** What differs between two plans, in the words people see. */
export interface PlanDiffItem {
  kind: "added" | "removed" | "changed";
  text: string;
}

export interface PlanDiffSection {
  title: string;
  items: PlanDiffItem[];
}

type ChangeKind = PlanDiffItem["kind"];

/** A kind of work that is new, gone or different. */
export interface DirectionChange {
  kind: ChangeKind;
  /** As it is in the new plan, or as it was when it's gone. */
  direction: PlanDirection;
  was: PlanDirection | null;
  addedTerms: string[];
  removedTerms: string[];
}

/** One detail with a name, such as the lowest pay. A single value has at most one on each side. */
export interface FactChange {
  section: "Where and how" | "Limits" | "Job sites";
  label: string;
  single: boolean;
  added: string[];
  removed: string[];
}

export interface LikeChange {
  kind: ChangeKind;
  like: PlanLike;
  /** How much it mattered before, when that changed. */
  was: LikeWeight | null;
}

export interface PlanChanges {
  directions: DirectionChange[];
  /** Kinds of work that stay exactly as they are. */
  kept: PlanDirection[];
  facts: FactChange[];
  likes: LikeChange[];
}

const quoted = (items: string[]) => items.map((i) => `“${i}”`).join(", ");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const missingFrom = (items: string[], other: string[]) => items.filter((i) => !other.some((o) => same(o, i)));

export const goalText = (priority: PlanDirection["priority"]): string => (priority === "main" ? "main goal" : "fine for now");
export const weightText = (weight: LikeWeight): string => (weight === "important" ? "important" : "nice to have");

export const payText = (floor: PlanSalaryFloor): string =>
  `${floor.currency} ${floor.amount.toLocaleString("en-US")} a ${floor.period}`;

function directionChanges(before: PlanDirection[], after: PlanDirection[]): Pick<PlanChanges, "directions" | "kept"> {
  const directions: DirectionChange[] = [];
  const kept: PlanDirection[] = [];
  const matched = new Set<string>();
  for (const d of after) {
    const was = before.find((b) => b.id === d.id) ?? before.find((b) => same(b.name, d.name));
    if (!was || matched.has(was.id)) {
      directions.push({ kind: "added", direction: d, was: null, addedTerms: d.terms, removedTerms: [] });
      continue;
    }
    matched.add(was.id);
    const [addedTerms, removedTerms] = [missingFrom(d.terms, was.terms), missingFrom(was.terms, d.terms)];
    const stays = was.name === d.name && was.enabled === d.enabled && was.priority === d.priority && !addedTerms.length && !removedTerms.length;
    if (stays) kept.push(d);
    else directions.push({ kind: "changed", direction: d, was, addedTerms, removedTerms });
  }
  for (const b of before) {
    if (!matched.has(b.id)) directions.push({ kind: "removed", direction: b, was: b, addedTerms: [], removedTerms: b.terms });
  }
  return { directions, kept };
}

function likeChanges(before: PlanLike[], after: PlanLike[]): LikeChange[] {
  const out: LikeChange[] = [];
  for (const like of after) {
    const old = before.find((b) => same(b.text, like.text));
    if (!old) out.push({ kind: "added", like, was: null });
    else if (old.weight !== like.weight) out.push({ kind: "changed", like, was: old.weight });
  }
  for (const like of before) if (!after.some((l) => same(l.text, like.text))) out.push({ kind: "removed", like, was: null });
  return out;
}

/** Everything but the brief that differs between two plans. */
export function planChanges(before: SearchPlan, after: SearchPlan): PlanChanges {
  const list = (section: FactChange["section"], label: string, was: string[], now: string[]): FactChange => ({
    section, label, single: false, added: missingFrom(now, was), removed: missingFrom(was, now),
  });
  const value = (section: FactChange["section"], label: string, was: string, now: string): FactChange => ({
    section, label, single: true, added: now && now !== was ? [now] : [], removed: was && now !== was ? [was] : [],
  });
  const [was, now] = [before.locations[0], after.locations[0]];
  const pay = (p: SearchPlan) => (p.salaryFloor ? payText(p.salaryFloor) : "");
  const sites = (p: SearchPlan) => p.sources.filter((s) => s.enabled).map((s) => SOURCE_NAMES[s.id]);
  const modes = (l: typeof was) => (l?.workModes ?? []).map((m) => WORK_MODE_LABELS[m]);
  const facts = [
    value("Where and how", "Place", was?.name ?? "", now?.name ?? ""),
    list("Where and how", "Ways of working", modes(was), modes(now)),
    list("Where and how", "Job types", before.jobTypes.map((t) => JOB_TYPE_LABELS[t]), after.jobTypes.map((t) => JOB_TYPE_LABELS[t])),
    list("Where and how", "Level", before.seniority.map((s) => SENIORITY_LABELS[s]), after.seniority.map((s) => SENIORITY_LABELS[s])),
    value("Limits", "Lowest pay", pay(before), pay(after)),
    list("Limits", "Deal-breakers", before.dealbreakers, after.dealbreakers),
    list("Limits", "Languages", before.languages, after.languages),
    value("Limits", "Permission to work", before.workAuthorization, after.workAuthorization),
    list("Limits", "Work you don't want", before.avoidWork, after.avoidWork),
    list("Limits", "Skills to avoid", before.avoidSkills, after.avoidSkills),
    list("Limits", "Companies to skip", before.blockedCompanies, after.blockedCompanies),
    list("Job sites", "Searching", sites(before), sites(after)),
    list("Job sites", "Companies to check", before.companies, after.companies),
    value("Job sites", "Dream mode", before.dreamMode ? "on" : "off", after.dreamMode ? "on" : "off"),
  ];
  return {
    ...directionChanges(before.directions, after.directions),
    facts: facts.filter((f) => f.added.length > 0 || f.removed.length > 0),
    likes: likeChanges(before.likes, after.likes),
  };
}

function directionItems({ kind, direction: d, was, addedTerms, removedTerms }: DirectionChange): PlanDiffItem[] {
  if (kind === "removed") return [{ kind, text: d.name }];
  if (!was) {
    const words = d.terms.length ? `, searching ${quoted(d.terms)}` : "";
    return [{ kind, text: d.enabled ? `${d.name} (${goalText(d.priority)})${words}` : `${d.name}, only a suggestion and switched off` }];
  }
  const out: PlanDiffItem[] = [];
  if (was.name !== d.name) out.push({ kind, text: `${was.name} is now called ${d.name}` });
  if (was.enabled !== d.enabled) out.push({ kind, text: `${d.name}: switched ${d.enabled ? "on" : "off"}` });
  if (was.priority !== d.priority) out.push({ kind, text: `${d.name}: ${goalText(was.priority)} → ${goalText(d.priority)}` });
  return [...out, ...listItems(`Search words for ${d.name}`, addedTerms, removedTerms)];
}

const listItems = (label: string, added: string[], removed: string[]): PlanDiffItem[] => [
  ...(added.length ? [{ kind: "added" as const, text: `${label}: ${added.join(", ")}` }] : []),
  ...(removed.length ? [{ kind: "removed" as const, text: `${label}: ${removed.join(", ")}` }] : []),
];

const factItems = ({ label, single, added, removed }: FactChange): PlanDiffItem[] =>
  single && added.length && removed.length ? [{ kind: "changed", text: `${label}: ${removed[0]} → ${added[0]}` }] : listItems(label, added, removed);

const likeItem = ({ kind, like, was }: LikeChange): PlanDiffItem => ({
  kind,
  text: was ? `${like.text}: ${weightText(was)} → ${weightText(like.weight)}` : kind === "removed" ? like.text : `${like.text} (${weightText(like.weight)})`,
});

/** The same in words, grouped like the plan screen. Empty when nothing differs. */
export function diffPlans(before: SearchPlan, after: SearchPlan): PlanDiffSection[] {
  const { directions, facts, likes } = planChanges(before, after);
  const factSection = (title: FactChange["section"]) => ({ title, items: facts.filter((f) => f.section === title).flatMap(factItems) });
  return [
    { title: "Kinds of work", items: directions.flatMap(directionItems) },
    factSection("Where and how"),
    factSection("Limits"),
    { title: "What you'd like", items: likes.map(likeItem) },
    factSection("Job sites"),
  ].filter((s) => s.items.length > 0);
}

export interface TextPart {
  kind: "same" | "added" | "removed";
  text: string;
}

const sentences = (text: string): string[] =>
  Array.from(new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text), (s) => s.segment).filter((s) => s.trim());

/** Two versions of the brief, sentence by sentence: what stayed, went and came. */
export function diffText(before: string, after: string): TextPart[] {
  const [a, b] = [sentences(before), sentences(after)];
  const equal = (i: number, j: number) => a[i].trim() === b[j].trim();
  // Longest common run of sentences, counted from the end.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = equal(i, j) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const out: TextPart[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && equal(i, j)) {
      out.push({ kind: "same", text: b[j++] });
      i++;
    } else if (i < a.length && (j >= b.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
      out.push({ kind: "removed", text: a[i++] });
    } else {
      out.push({ kind: "added", text: b[j++] });
    }
  }
  return out;
}
