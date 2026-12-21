import { NextResponse } from "next/server";
import { exportLocalDatabase, LocalDataError } from "@/lib/db/local/backup";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

/** Settings → Data → "Download a backup": streams shortlisted-backup-YYYY-MM-DD.tar.gz. */
export async function GET() {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const upstream = await exportLocalDatabase();
    const day = new Date().toISOString().slice(0, 10);
    const headers = new Headers({
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="shortlisted-backup-${day}.tar.gz"`,
      "Cache-Control": "no-store",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("Content-Length", length);
    return new Response(upstream.body, { status: 200, headers });
  } catch (err) {
    const status = err instanceof LocalDataError ? err.status : 500;
    const message = err instanceof Error ? err.message : String(err);
    console.error("[data/export]", message);
    return NextResponse.json({ error: message }, { status });
  }
}
