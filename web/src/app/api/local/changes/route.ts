import { NextRequest, NextResponse } from "next/server";
import { isLocalMode } from "@/lib/db/mode";
import { isChangeTable, readChanges } from "@/lib/db/local/changes";
import { runLocalSql } from "@/lib/db/local/hostClient";
import { resolveDbProfile } from "@/lib/demo/profile";

export const dynamic = "force-dynamic";

/**
 * Live updates in local mode (polled by lib/realtime/subscribe.ts in place of Supabase
 * Realtime). GET ?table=jobs|automation_runs[&after=<cursor>][&filter=workflow_id=eq.X]
 * A browser in demo mode gets the demo workspace's changes, whatever the data mode.
 */
export async function GET(req: NextRequest) {
  const profile = await resolveDbProfile();
  if (profile === "real" && !isLocalMode()) {
    return NextResponse.json({ error: "Live updates come from Supabase in this setup." }, { status: 404 });
  }
  const params = req.nextUrl.searchParams;
  const table = params.get("table") ?? "";
  if (!isChangeTable(table)) {
    return NextResponse.json({ error: `Unknown table: ${table}` }, { status: 400 });
  }
  const afterRaw = params.get("after");
  const after = afterRaw === null || afterRaw === "" ? null : Number(afterRaw);
  if (after !== null && !Number.isFinite(after)) {
    return NextResponse.json({ error: "after must be a number" }, { status: 400 });
  }
  try {
    const result = await readChanges(async (sql) => (await runLocalSql(sql, profile)).rows, {
      table,
      after,
      filter: params.get("filter"),
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.startsWith("Unsupported live-update filter") ? 400 : 503;
    return NextResponse.json({ error: message }, { status });
  }
}
