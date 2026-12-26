import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { moveJobTo } from "@/lib/supabase/queries";
import type { MoveFields } from "@/lib/jobs/maybe";

const textOrNull = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 200) : null);
const dateOrNull = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);

/** The values from before a move, for Undo. */
function readBefore(value: unknown): MoveFields | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { maybe_reason, maybe_since, moved_to_list_at, is_interested } = value as Record<string, unknown>;
  return {
    maybe_reason: textOrNull(maybe_reason),
    maybe_since: dateOrNull(maybe_since),
    moved_to_list_at: dateOrNull(moved_to_list_at),
    is_interested: typeof is_interested === "boolean" ? is_interested : null,
  };
}

/** The user moves a job to their list or to Maybe. Nothing else happens: no resume is started. */
export async function POST(request: Request, { params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  const body = (await request.json().catch(() => null)) as { to?: unknown; before?: unknown } | null;
  if (body?.to !== "list" && body?.to !== "maybe") {
    return NextResponse.json({ error: "Choose where the job should go." }, { status: 400 });
  }
  try {
    const job = await moveJobTo(job_id, body.to, readBefore(body.before));
    if (!job) return NextResponse.json({ error: "This job can't be moved any more. You may have applied to it already." }, { status: 409 });
    revalidateTag("dashboard-stats", "default");
    return NextResponse.json(job);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/maybe_since/.test(message)) {
      return NextResponse.json({ error: "Finish the database update on your computer first, then try again." }, { status: 409 });
    }
    console.error("[MoveJob] Failed:", err);
    return NextResponse.json({ error: "Couldn't move that job. Try again." }, { status: 500 });
  }
}
