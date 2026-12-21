import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { MoveError } from "@/lib/db/move/copy";
import { checkMove, getMoveStatus, startMove, type MoveDirection } from "@/lib/db/move/job";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

/** Settings → Data: start moving all data to Supabase or to this computer. */
export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => ({}))) as { direction?: string; usePrevious?: boolean };
  if (body.direction !== "to-supabase" && body.direction !== "to-local") {
    return NextResponse.json({ error: "direction must be to-supabase or to-local." }, { status: 400 });
  }
  const direction = body.direction as MoveDirection;
  const options = { usePrevious: Boolean(body.usePrevious) };
  const check = await checkMove(direction, options);
  if (check.problem) return NextResponse.json({ error: check.problem }, { status: 409 });
  try {
    return NextResponse.json(startMove(direction, options), { status: 202 });
  } catch (err) {
    const status = err instanceof MoveError ? 409 : 500;
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status });
  }
}

/** Progress of the current (or last) move. */
export async function GET() {
  const status = getMoveStatus();
  if (status?.state === "done" && !status.revalidated) {
    // Cached pages still show the old database's numbers.
    status.revalidated = true;
    try {
      revalidateTag("dashboard-stats", "default");
      revalidatePath("/", "layout");
    } catch {
      // A reload shows fresh data anyway.
    }
  }
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
