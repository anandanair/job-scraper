import { NextResponse } from "next/server";
import { checkMove, type MoveDirection } from "@/lib/db/move/job";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

/**
 * Settings → Data, before a move: how much would be copied, whether the destination already
 * has data (it would be replaced), and anything that blocks the move.
 */
export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => ({}))) as { direction?: string; usePrevious?: boolean };
  if (body.direction !== "to-supabase" && body.direction !== "to-local") {
    return NextResponse.json({ error: "direction must be to-supabase or to-local." }, { status: 400 });
  }
  const check = await checkMove(body.direction as MoveDirection, { usePrevious: Boolean(body.usePrevious) });
  return NextResponse.json(check, { headers: { "Cache-Control": "no-store" } });
}
