import fs from "fs";
import { NextResponse } from "next/server";
import { getDataDir } from "@/lib/paths";
import { newestMetaFile } from "@/lib/meta-dir";

export const dynamic = "force-dynamic";

/**
 * GET /api/system/update-status
 *
 * Progress of the latest in-app update, written by scripts/updater.mjs to
 * .shortlisted/update-status.json (.jobtrack/ when a pre-rename updater runs). While the
 * app is down for the update, the updater serves the same file on this path itself.
 */
export async function GET() {
  const file = newestMetaFile(getDataDir(), "update-status.json");
  try {
    if (!file) throw new Error("no status");
    const data = JSON.parse(fs.readFileSync(file, "utf-8"));
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ state: "none" }, { headers: { "Cache-Control": "no-store" } });
  }
}
