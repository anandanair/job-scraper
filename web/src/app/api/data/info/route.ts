import { NextResponse } from "next/server";
import { getLocalDataInfo } from "@/lib/db/local/backup";

export const dynamic = "force-dynamic";

/** Settings → Data: where the data lives, its size and the last backup. */
export async function GET() {
  return NextResponse.json(getLocalDataInfo(), { headers: { "Cache-Control": "no-store" } });
}
