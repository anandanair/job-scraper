import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getDataDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

/**
 * GET /api/system/update-status
 *
 * Progress of the latest in-app update, written by scripts/updater.mjs to
 * .jobtrack/update-status.json. While JobTrack is down for the update, the
 * updater serves the same file on this path itself.
 */
export async function GET() {
  const file = path.join(getDataDir(), ".jobtrack", "update-status.json");
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf-8"));
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ state: "none" }, { headers: { "Cache-Control": "no-store" } });
  }
}
