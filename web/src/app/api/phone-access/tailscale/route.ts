import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { setTailscaleAccess } from "@/lib/phone-access/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      host?: string | null;
    };
    const nextHost =
      body.host === null || body.host === "" ? null : String(body.host ?? "");
    const status = await setTailscaleAccess(nextHost, request.headers.get("host"));
    return NextResponse.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
