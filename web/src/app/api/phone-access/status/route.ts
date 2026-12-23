import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { getPhoneAccessStatus } from "@/lib/phone-access/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const blocked = await guardPhoneAccessRoute(request);
  if (blocked) return blocked;
  try {
    const status = await getPhoneAccessStatus(request.headers.get("host"));
    return NextResponse.json(status);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
