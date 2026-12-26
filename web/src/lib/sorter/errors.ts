import { isTransientLLMError } from "@/lib/llm/gateway";
import { SorterError, type SorterErrorKind } from "./types";

const HOUR = 3_600_000;
const BLOCKED = /"code"\s*:\s*"(safety|prohibited_content|blocklist|image_safety|content_blocked)"|blocked due to safety/i;
const BAD_KEY = /api[ _]key|API_KEY_INVALID|unauthenticated|permission[ _]denied/i;
/** The model ran out of room for its answer. Fewer jobs at once may still work. */
const CUT_OFF = /returned empty (content|text|output)/i;
const PER_DAY = /per[ _-]?day|daily/i;
const PER_MINUTE = /per[ _-]?minute/i;

const pacificHour = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" });

/** Google's daily limits start again at midnight Pacific time. */
export function nextGoogleReset(now: Date = new Date()): Date {
  // The first whole hour that is midnight there, so days on which the clocks change work too.
  let next = Math.floor(now.getTime() / HOUR) * HOUR + HOUR;
  while (Number(pacificHour.format(next)) !== 0) next += HOUR;
  return new Date(next);
}

export interface ProviderProblem {
  error: SorterError;
  /** Worth another try after waiting. */
  retry: boolean;
  /** The provider said which limit was hit. */
  limitNamed: boolean;
}

/** Reads what went wrong from a failed call, whichever library threw it. */
export function readProviderError(err: unknown, { google, now = new Date() }: { google: boolean; now?: Date }): ProviderProblem {
  const e = (err ?? {}) as { message?: string; status?: number; statusCode?: number; body?: unknown };
  const message = e.message || String(err);
  const status = e.status ?? e.statusCode;
  const text = `${message} ${typeof e.body === "string" ? e.body : ""}`;
  const problem = (kind: SorterErrorKind, more: Partial<Omit<ProviderProblem, "error">> & { until?: Date | null } = {}): ProviderProblem => ({
    error: new SorterError(kind, message.slice(0, 300), more.until ?? null),
    retry: more.retry ?? false,
    limitNamed: more.limitNamed ?? false,
  });

  if (status === 429 || /resource_exhausted|too many requests|rate limit/i.test(text)) {
    if (PER_DAY.test(text)) return problem("daily_limit", { limitNamed: true, until: google ? nextGoogleReset(now) : null });
    return problem("minute_limit", { retry: true, limitNamed: PER_MINUTE.test(text) });
  }
  if (BLOCKED.test(text)) return problem("blocked_text");
  if (status === 401 || status === 403 || (status === 400 && BAD_KEY.test(text)) || /API key (not configured|is required)/i.test(text)) {
    return problem("bad_key");
  }
  if (status === 400 || status === 422 || (status === undefined && CUT_OFF.test(text))) return problem("bad_answer"); // this request is the problem
  return problem("unavailable", { retry: isTransientLLMError(err) });
}
