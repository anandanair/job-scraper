import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { setWifiAccess } from "@/lib/phone-access/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      enabled?: boolean;
      preferredIp?: string | null;
      port?: number;
    };
    const status = await setWifiAccess({
      enabled: Boolean(body.enabled),
      preferredIp: body.preferredIp,
      port: body.port,
      hostHeader: request.headers.get("host"),
    });
    return NextResponse.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
