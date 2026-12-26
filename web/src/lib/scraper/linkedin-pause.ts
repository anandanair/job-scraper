import type { SupabaseClient } from "@supabase/supabase-js";
import { ImpersonationUnavailableError, IMPIT_FIX_HINT } from "../impit-client";
import { currentEnvironment, getCooldown, recordBlock, recordClean } from "./cooldowns";
import { blockReasonFor, describeLinkedInBlock, LinkedInRunGuard } from "./linkedin-transport";
import type { LinkedInBlockInfo, SourceProgressEvent } from "./types";

/** GitHub runs log in UTC, so name the zone there; local runs use the computer's own time. */
function messageTimeZone(): string | undefined {
  return currentEnvironment() === "github" ? "UTC" : undefined;
}

/**
 * Runs `work` against LinkedIn, and keeps LinkedIn's pause (scraper_cooldowns):
 * - while an earlier pause is in force, `work` doesn't run at all;
 * - rate limits are waited out by the guard (1, 2, 4 min, then 10-min breaks, up to 45 min);
 * - a hard block, the sign-in wall, or a spent waiting budget starts a new pause;
 * - a clean run resets it, so the next pause is the shortest again.
 * `value` is null when `work` didn't run or LinkedIn can't be reached safely from this computer.
 */
export async function withLinkedInPause<T>(
  supabase: SupabaseClient | null | undefined,
  onProgress: ((event: SourceProgressEvent) => void) | undefined,
  work: (guard: LinkedInRunGuard) => Promise<T>,
  /** How long to wait in total when LinkedIn says to slow down. Default 45 minutes. */
  waitBudgetMs?: number
): Promise<{ value: T | null; blocked: LinkedInBlockInfo | null }> {
  const announce = (blocked: LinkedInBlockInfo) => {
    onProgress?.({ kind: "blocked", reason: blocked.reason, until: blocked.until, message: blocked.message });
    return blocked;
  };

  const paused = await getCooldown(supabase, "linkedin");
  if (paused) {
    const reason = blockReasonFor(paused.state);
    const blocked = announce({
      reason,
      until: paused.until.toISOString(),
      message: describeLinkedInBlock(reason, paused.until, { pausedBefore: true, timeZone: messageTimeZone() }),
      pausedBefore: true,
    });
    console.log(`[LinkedIn] Skipping LinkedIn: paused until ${paused.until.toISOString()} after an earlier ${paused.state}.`);
    return { value: null, blocked };
  }

  const guard = new LinkedInRunGuard({
    waitBudgetMs,
    onCooldown: (seconds, attempt) => onProgress?.({ kind: "cooling_down", seconds, attempt }),
  });

  let value: T;
  try {
    value = await work(guard);
  } catch (err) {
    if (!(err instanceof ImpersonationUnavailableError)) throw err;
    console.warn(`[LinkedIn] Skipping LinkedIn: browser impersonation (impit) could not load (${err.reason}). ${IMPIT_FIX_HINT}`);
    const blocked = announce({
      reason: "no_impersonation",
      until: null,
      message: describeLinkedInBlock("no_impersonation", null),
      pausedBefore: false,
    });
    return { value: null, blocked };
  }

  if (guard.stopped) {
    const { state, status, retryAfterMs } = guard.stopped;
    const until = await recordBlock(supabase, "linkedin", state, status, retryAfterMs);
    const reason = blockReasonFor(state);
    const blocked = announce({
      reason,
      until: until.toISOString(),
      message: describeLinkedInBlock(reason, until, { waited: guard.waitedMs > 0, timeZone: messageTimeZone() }),
      pausedBefore: false,
    });
    console.warn(`[LinkedIn] ${blocked.message}`);
    return { value, blocked };
  }

  await recordClean(supabase, "linkedin");
  return { value, blocked: null };
}
