import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { getPairingAlertStatus } from "@/lib/phone-access/service";

export const dynamic = "force-dynamic";

/** Phones waiting for approval. Polled by the pairing alert on every desktop page, so keep it cheap. */
export async function GET(request: Request) {
  const blocked = await guardPhoneAccessRoute(request);
  if (blocked) return blocked;
  return NextResponse.json(getPairingAlertStatus(request.headers.get("host")));
}
