import { isPassReason } from "@/lib/sightings/codes";

/** The database has no jobs.pass_reason column yet (its update is still waiting to run). */
export function isPassReasonMissing(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /pass_reason/.test(message) && /schema cache|does not exist/i.test(message);
}

export class DatabaseUpdateNeededError extends Error {}

/**
 * Saves a job update. Before the database update has run there is no reason to clear, so Keep and
 * Undo save without it. A reason the user picked can't be saved then: DatabaseUpdateNeededError.
 */
export async function saveWithPassReason<U extends { pass_reason?: unknown }, T>(
  updates: U,
  save: (updates: U) => Promise<T>
): Promise<T> {
  try {
    return await save(updates);
  } catch (err) {
    if (!isPassReasonMissing(err)) throw err;
    const { pass_reason: reason, ...rest } = updates;
    if (reason !== null || Object.keys(rest).length === 0) {
      throw new DatabaseUpdateNeededError("Finish the database update on your computer first, then try again.");
    }
    return save(rest as U);
  }
}

/**
 * Checks and fills jobs.pass_reason on a job update: only the fixed reasons are accepted, and a
 * change of interest away from "passed" (e.g. Undo) clears the reason. Returns an error message
 * for an unknown reason, otherwise null (`updates` may gain pass_reason: null).
 */
export function applyPassReasonRules(updates: { is_interested?: boolean | null; pass_reason?: unknown }): string | null {
  if ("pass_reason" in updates && updates.pass_reason !== null && !isPassReason(updates.pass_reason)) {
    return "Unknown pass reason";
  }
  if ("is_interested" in updates && updates.is_interested !== false && !("pass_reason" in updates)) {
    updates.pass_reason = null;
  }
  return null;
}
