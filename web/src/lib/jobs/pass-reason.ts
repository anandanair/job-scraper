import { isPassReason } from "@/lib/sightings/codes";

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
