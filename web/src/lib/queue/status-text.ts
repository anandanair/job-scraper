/** What the status line says. Kept apart from the database part, so the browser can use it. */

export type NextCheck =
  /** Every hour on this computer. `at` is about when; null when it isn't known. */
  { kind: "hourly"; at: string | null } | { kind: "manual" } | { kind: "github" };

export interface QueueProblem {
  kind: "plan" | "sorter" | "limit" | "linkedin";
  text: string;
  /** When it ends by itself. */
  until?: string | null;
  /** Where the user can fix it. */
  href?: string;
}

export interface QueueStatusInfo {
  /** Strong titles in a place the person can work, not read yet. */
  waiting: number;
  next: NextCheck;
  problem: QueueProblem | null;
}

/** What the button says when only the user can fix it. */
export const PROBLEM_LABELS: Record<QueueProblem["kind"], string> = {
  plan: "Approve your plan",
  sorter: "Check your AI key",
  limit: "AI limit reached",
  linkedin: "LinkedIn rests",
};

/** LinkedIn's rest ends by itself and isn't worth a warning. */
export const needsUser = ({ kind }: QueueProblem): boolean => kind !== "linkedin";

const plural = (n: number, one: string, many: string) => `${n || "No"} ${n === 1 ? one : many}`;
const TEN_MINUTES = 600_000;

/** "3 PM" or "3:20 PM", to the nearest ten minutes, because the time is only about right. */
export function aboutTime(iso: string, timeZone?: string): string {
  const at = new Date(Math.round(Date.parse(iso) / TEN_MINUTES) * TEN_MINUTES);
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }).replace(":00", "");
}

function nextText(next: NextCheck, now: number, timeZone?: string): string {
  if (next.kind === "manual") return "looks for jobs when you ask";
  if (next.kind === "github") return "GitHub looks every hour";
  // Overdue: the computer was off or asleep, and the next hourly check picks it up.
  return next.at && Date.parse(next.at) > now + 60_000 ? `next check around ${aboutTime(next.at, timeZone)}` : "next check within the hour";
}

export function problemText({ text, until }: QueueProblem, now: number = Date.now(), timeZone?: string): string {
  if (!until) return text;
  const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone });
  const at = Date.parse(until);
  const when = day(at) === day(now) ? "" : day(at) === day(now + 86_400_000) ? "tomorrow at " : `${new Date(at).toLocaleDateString("en-US", { weekday: "long", timeZone })} at `;
  return `${text} until about ${when}${aboutTime(until, timeZone)}`;
}

/** The parts of the line, in order. The last one says what happens next, or what is wrong. */
export function statusParts(status: QueueStatusInfo, { running = false, now = Date.now(), timeZone }: { running?: boolean; now?: number; timeZone?: string } = {}): string[] {
  const last = running ? "looking for jobs now" : status.problem ? problemText(status.problem, now, timeZone) : nextText(status.next, now, timeZone);
  return [plural(status.waiting, "promising job waiting", "promising jobs waiting"), last];
}
