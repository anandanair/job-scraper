import { NextResponse } from "next/server";
import { LocalDataError, switchToLocal } from "@/lib/db/local/backup";
import { getDatabaseStatus } from "@/lib/setup/databaseStatus";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

/** Setup step 1, "On this computer": use the local database and wait until it is ready. */
export async function POST() {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    await switchToLocal();
    const db = await getDatabaseStatus();
    if (!db.connected) {
      return NextResponse.json(
        { error: `Your data could not be set up (missing: ${db.missingTables.join(", ") || "unknown"}).` },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true, dbMode: db.mode });
  } catch (err) {
    const status = err instanceof LocalDataError ? err.status : 500;
    const message = err instanceof Error ? err.message : String(err);
    console.error("[setup/local]", message);
    return NextResponse.json({ error: message }, { status });
  }
}
