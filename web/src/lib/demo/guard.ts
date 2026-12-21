import { NextResponse } from "next/server";
import { isDemoRequest } from "./profile";

export const DEMO_UNAVAILABLE_MESSAGE = "Not available in demo mode.";

/**
 * For routes that act on the user's real setup (runs, schedule, updates, backups, moving
 * data, setup): a 409 response for a browser in demo mode, else null.
 *
 *   const blocked = await demoGuard();
 *   if (blocked) return blocked;
 */
export async function demoGuard(): Promise<NextResponse | null> {
  if (!(await isDemoRequest())) return null;
  return NextResponse.json({ success: false, error: DEMO_UNAVAILABLE_MESSAGE, demo: true }, { status: 409 });
}
