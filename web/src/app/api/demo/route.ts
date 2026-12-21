import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { DEMO_COOKIE, DEMO_COOKIE_OPTIONS } from "@/lib/demo/cookie";
import { isDemoAvailable, isDemoRequest } from "@/lib/demo/profile";
import { enableDemo, releaseDemo, resetDemo } from "@/lib/demo/service";

export const dynamic = "force-dynamic";

/** GET: whether demo mode is available here and on for this browser. */
export async function GET() {
  return NextResponse.json({ available: isDemoAvailable(), enabled: await isDemoRequest() });
}

/**
 * POST { action: "enable" | "disable" | "reset" }
 * Turns demo mode on or off for this browser (cookie), or puts the sample data back.
 */
export async function POST(request: Request) {
  if (!isDemoAvailable()) {
    return NextResponse.json({ success: false, error: "Demo mode needs the desktop or local app." }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  try {
    switch (body.action) {
      case "enable": {
        await enableDemo();
        const res = NextResponse.json({ success: true, enabled: true });
        res.cookies.set(DEMO_COOKIE, "1", DEMO_COOKIE_OPTIONS);
        return res;
      }
      case "disable": {
        releaseDemo();
        const res = NextResponse.json({ success: true, enabled: false });
        res.cookies.delete(DEMO_COOKIE);
        return res;
      }
      case "reset": {
        await resetDemo();
        revalidateTag("dashboard-stats", "default");
        return NextResponse.json({ success: true, enabled: await isDemoRequest() });
      }
      default:
        return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[demo]", message);
    return NextResponse.json({ success: false, error: `Couldn't open the demo: ${message}` }, { status: 500 });
  }
}
