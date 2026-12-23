import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { recheckAnywhereAccess, setAnywhereAccess } from "@/lib/phone-access/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      enabled?: boolean;
      action?: string;
    };
    if (body.action === "recheck") {
      const status = await recheckAnywhereAccess(request.headers.get("host"));
      return NextResponse.json(status);
    }
    const status = await setAnywhereAccess({
      enabled: Boolean(body.enabled),
      hostHeader: request.headers.get("host"),
      wait: false,
    });
    return NextResponse.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
