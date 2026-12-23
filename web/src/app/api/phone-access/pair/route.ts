import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { createPhonePairSession } from "@/lib/phone-access/service";
import type { PhoneConnectionMode } from "@/lib/phone-access/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      mode?: string;
    };
    const mode: PhoneConnectionMode = body.mode === "anywhere" || body.mode === "tailscale" ? body.mode : "wifi";
    const session = await createPhonePairSession(mode, request.headers.get("host"));
    return NextResponse.json(session);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
