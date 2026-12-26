import {
  emptyPlan,
  enabledDirections,
  isSingaporePlan,
  JOB_TYPES,
  LIKE_TOPICS,
  PLAN_LIMITS,
  PLAN_SENIORITIES,
  PLAN_SOURCES,
  WORK_MODES,
  type LikeTopic,
  type PlanDirection,
  type PlanLike,
  type PlanLocation,
  type PlanSalaryFloor,
  type PlanSource,
  type SearchPlan,
} from "./types";

export const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** One line of text: spaces collapsed, trimmed, cut to length. */
export function cleanText(value: unknown, max: number = PLAN_LIMITS.text): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";
}

/** Free text that may keep its line breaks. */
export const cleanBlock = (value: unknown, max: number): string =>
  typeof value === "string" ? value.replace(/\r\n/g, "\n").trim().slice(0, max) : "";

/** Unique, non-empty lines, ignoring case. */
export function cleanList(value: unknown, limit: number = PLAN_LIMITS.listItems, max?: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list(value)) {
    const text = cleanText(item, max);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Plain search words only: job sites get one term per request, never OR. "A OR B" and "A | B"
 * become two terms; quotes and brackets are dropped.
 */
export function cleanTerms(value: unknown): string[] {
  const parts = list(value).flatMap((v) => (typeof v === "string" ? v.split(/\s+OR\s+|\s*\|\s*/) : []));
  return cleanList(
    parts.map((p) => p.replace(/["“”()[\]{}]/g, " ").replace(/\s+(AND|NOT)\s+/g, " ")),
    PLAN_LIMITS.termsPerDirection,
    PLAN_LIMITS.term
  );
}

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): T[] =>
  allowed.filter((a) => list(value).includes(a));

export function slugId(name: string): string {
  return (
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "direction"
  );
}

function sanitizeDirections(value: unknown): PlanDirection[] {
  const out: PlanDirection[] = [];
  const ids = new Set<string>();
  for (const item of list(value)) {
    const d = record(item);
    const terms = cleanTerms(d.terms);
    const name = cleanText(d.name, 80) || terms[0];
    if (!name) continue;
    const base = cleanText(d.id, 60) || slugId(name);
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    out.push({
      id,
      name,
      priority: d.priority === "fine" ? "fine" : "main",
      enabled: d.enabled !== false,
      reason: cleanText(d.reason, 240),
      terms,
      remoteTags: cleanList(d.remoteTags, 5, 40).map((t) => t.toLowerCase()),
    });
    if (out.length >= PLAN_LIMITS.directions) break;
  }
  return out;
}

function sanitizeLocations(value: unknown): PlanLocation[] {
  for (const item of list(value)) {
    const l = record(item);
    const name = cleanText(l.name);
    if (!name) continue;
    const geoId = typeof l.geoId === "number" ? String(l.geoId) : cleanText(l.geoId, 40);
    return [{ name, geoId, workModes: oneOf(WORK_MODES, l.workModes) }]; // one location for now
  }
  return [];
}

function sanitizeSalaryFloor(value: unknown): PlanSalaryFloor | null {
  const s = record(value);
  const amount = Number(s.amount);
  const currency = cleanText(s.currency, 3).toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency)) return null;
  return { amount: Math.round(amount), currency, period: s.period === "year" ? "year" : "month" };
}

function sanitizeLikes(value: unknown): PlanLike[] {
  const out: PlanLike[] = [];
  const seen = new Set<string>();
  for (const item of list(value)) {
    const l = record(item);
    const text = cleanText(l.text);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push({
      text,
      about: LIKE_TOPICS.find((a) => a === l.about) ?? "job",
      weight: l.weight === "important" ? "important" : "nice",
      guessed: l.guessed === true,
    });
    if (out.length >= PLAN_LIMITS.likes) break;
  }
  return out;
}

/** Likes from the lists that plans and settings had before: skills, and what matters in a company. */
export const likesFromLists = (skills: unknown, company: unknown): PlanLike[] =>
  sanitizeLikes(
    ([["skill", skills], ["company", company]] as [LikeTopic, unknown][]).flatMap(([about, items]) =>
      cleanList(items).map((text) => ({ text, about }))
    )
  );

function sanitizeSources(value: unknown): PlanSource[] {
  const given = list(value).map(record);
  return PLAN_SOURCES.flatMap((id) => {
    const s = given.find((x) => x.id === id);
    return s ? [{ id, enabled: s.enabled !== false, reason: cleanText(s.reason, 240) }] : [];
  });
}

/** Turns anything (saved JSON, a form, an AI answer) into a well-formed plan. Never throws. */
export function sanitizePlan(raw: unknown): SearchPlan {
  const p = record(raw);
  // Plans saved before the brief had the user's own words, notes and two lists of likes.
  const brief = p.brief ?? [p.ownWords, p.notes].filter(Boolean).join("\n");
  const plan: SearchPlan = {
    ...emptyPlan(),
    brief: cleanBlock(brief, PLAN_LIMITS.brief),
    directions: sanitizeDirections(p.directions),
    locations: sanitizeLocations(p.locations),
    jobTypes: oneOf(JOB_TYPES, p.jobTypes),
    seniority: oneOf(PLAN_SENIORITIES, p.seniority),
    salaryFloor: sanitizeSalaryFloor(p.salaryFloor),
    languages: cleanList(p.languages),
    workAuthorization: cleanText(p.workAuthorization, 300),
    dealbreakers: cleanList(p.dealbreakers, undefined, 200),
    avoidWork: cleanList(p.avoidWork),
    avoidSkills: cleanList(p.avoidSkills),
    blockedCompanies: cleanList(p.blockedCompanies, 100),
    likes: Array.isArray(p.likes) ? sanitizeLikes(p.likes) : likesFromLists(p.favouriteSkills, p.culture),
    dreamMode: p.dreamMode === true,
    sources: sanitizeSources(p.sources),
    companies: cleanList(p.companies, 100),
  };
  // MyCareersFuture only lists Singapore jobs.
  if (!isSingaporePlan(plan)) plan.sources = plan.sources.filter((s) => s.id !== "careers_future");
  return plan;
}

/** What still stops a plan from being approved, in plain words. Empty when it's ready. */
export function planProblems(plan: SearchPlan): string[] {
  const problems: string[] = [];
  if (enabledDirections(plan).length === 0) problems.push("Switch on at least one direction with a search word.");
  if (plan.locations.length === 0) problems.push("Choose where you want to work.");
  if (!plan.sources.some((s) => s.enabled)) problems.push("Switch on at least one job site.");
  return problems;
}
