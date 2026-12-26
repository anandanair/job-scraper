import { NextResponse } from "next/server";
import { isDemoRequest } from "@/lib/demo/profile";
import { getQueueStatus } from "@/lib/queue/status";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

/** The status line on Home and Jobs. Null in the demo, which has no queue yet. */
export async function GET() {
  if (!isSupabaseConfigured() || (await isDemoRequest())) return NextResponse.json({ status: null });
  try {
    return NextResponse.json({ status: await getQueueStatus(await createSupabaseServerClient()) });
  } catch (err) {
    console.error("[QueueStatus] Failed:", err);
    return NextResponse.json({ error: "Couldn't check what is waiting." }, { status: 500 });
  }
}
