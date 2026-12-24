import { JOB_TYPE_LABELS, SENIORITY_LABELS, SOURCE_NAMES, WORK_MODE_LABELS } from "./labels";
import type { PlanDirection, PlanSalaryFloor, SearchPlan } from "./types";

/** What differs between two plans, in the words people see. */
export interface PlanDiffItem {
  kind: "added" | "removed" | "changed";
  text: string;
}

export interface PlanDiffSection {
  title: string;
  items: PlanDiffItem[];
}

const quoted = (items: string[]) => items.map((i) => `“${i}”`).join(", ");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const missingFrom = (items: string[], other: string[]) => items.filter((i) => !other.some((o) => same(o, i)));
const goal = (d: PlanDirection) => (d.priority === "main" ? "main goal" : "fine for now");

export const payText = (floor: PlanSalaryFloor): string =>
  `${floor.currency} ${floor.amount.toLocaleString("en-US")} a ${floor.period}`;

function listItems(label: string, before: string[], after: string[]): PlanDiffItem[] {
  const added = missingFrom(after, before);
  const removed = missingFrom(before, after);
  return [
    ...(added.length ? [{ kind: "added" as const, text: `${label}: ${added.join(", ")}` }] : []),
    ...(removed.length ? [{ kind: "removed" as const, text: `${label}: ${removed.join(", ")}` }] : []),
  ];
}

function valueItem(label: string, before: string, after: string): PlanDiffItem[] {
  if (before === after) return [];
  if (!before) return [{ kind: "added", text: `${label}: ${after}` }];
  if (!after) return [{ kind: "removed", text: `${label}: ${before}` }];
  return [{ kind: "changed", text: `${label}: ${before} → ${after}` }];
}

function directionItems(before: PlanDirection[], after: PlanDirection[]): PlanDiffItem[] {
  const out: PlanDiffItem[] = [];
  const matched = new Set<string>();
  for (const d of after) {
    const old = before.find((b) => b.id === d.id) ?? before.find((b) => same(b.name, d.name));
    if (!old || matched.has(old.id)) {
      const words = d.terms.length ? `, searching ${quoted(d.terms)}` : "";
      out.push(
        d.enabled
          ? { kind: "added", text: `${d.name} (${goal(d)})${words}` }
          : { kind: "added", text: `${d.name}, only a suggestion and switched off` }
      );
      continue;
    }
    matched.add(old.id);
    if (old.name !== d.name) out.push({ kind: "changed", text: `${old.name} is now called ${d.name}` });
    if (old.enabled !== d.enabled) out.push({ kind: "changed", text: `${d.name}: switched ${d.enabled ? "on" : "off"}` });
    if (old.priority !== d.priority) out.push({ kind: "changed", text: `${d.name}: ${goal(old)} → ${goal(d)}` });
    out.push(...listItems(`Search words for ${d.name}`, old.terms, d.terms));
  }
  for (const b of before) if (!matched.has(b.id)) out.push({ kind: "removed", text: b.name });
  return out;
}

function likeItems(before: SearchPlan, after: SearchPlan): PlanDiffItem[] {
  const weight = (w: string) => (w === "important" ? "important" : "nice to have");
  const out: PlanDiffItem[] = [];
  for (const l of after.likes) {
    const old = before.likes.find((b) => same(b.text, l.text));
    if (!old) out.push({ kind: "added", text: `${l.text} (${weight(l.weight)})` });
    else if (old.weight !== l.weight) out.push({ kind: "changed", text: `${l.text}: ${weight(old.weight)} → ${weight(l.weight)}` });
  }
  for (const b of before.likes) if (!after.likes.some((l) => same(l.text, b.text))) out.push({ kind: "removed", text: b.text });
  return out;
}

/** Everything but the brief that differs, grouped like the plan screen. Empty when nothing does. */
export function diffPlans(before: SearchPlan, after: SearchPlan): PlanDiffSection[] {
  const [was, now] = [before.locations[0], after.locations[0]];
  const pay = (p: SearchPlan) => (p.salaryFloor ? payText(p.salaryFloor) : "");
  const sites = (p: SearchPlan) => p.sources.filter((s) => s.enabled).map((s) => SOURCE_NAMES[s.id]);
  const sections: PlanDiffSection[] = [
    { title: "Kinds of work", items: directionItems(before.directions, after.directions) },
    {
      title: "Where and how",
      items: [
        ...valueItem("Place", was?.name ?? "", now?.name ?? ""),
        ...listItems("Ways of working", (was?.workModes ?? []).map((m) => WORK_MODE_LABELS[m]), (now?.workModes ?? []).map((m) => WORK_MODE_LABELS[m])),
        ...listItems("Job types", before.jobTypes.map((t) => JOB_TYPE_LABELS[t]), after.jobTypes.map((t) => JOB_TYPE_LABELS[t])),
        ...listItems("Level", before.seniority.map((s) => SENIORITY_LABELS[s]), after.seniority.map((s) => SENIORITY_LABELS[s])),
      ],
    },
    {
      title: "Limits",
      items: [
        ...valueItem("Lowest pay", pay(before), pay(after)),
        ...listItems("Deal-breakers", before.dealbreakers, after.dealbreakers),
        ...listItems("Languages", before.languages, after.languages),
        ...valueItem("Permission to work", before.workAuthorization, after.workAuthorization),
        ...listItems("Skills to avoid", before.avoidSkills, after.avoidSkills),
        ...listItems("Companies to skip", before.blockedCompanies, after.blockedCompanies),
      ],
    },
    { title: "What you'd like", items: likeItems(before, after) },
    {
      title: "Job sites",
      items: [
        ...listItems("Searching", sites(before), sites(after)),
        ...listItems("Companies to check", before.companies, after.companies),
        ...valueItem("Dream mode", before.dreamMode ? "on" : "off", after.dreamMode ? "on" : "off"),
      ],
    },
  ];
  return sections.filter((s) => s.items.length > 0);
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
