import { NextResponse } from "next/server";
import { demoGuard } from "@/lib/demo/guard";
import { PHONE_BLOCKED_MESSAGE } from "@/lib/phone-access/policy";
import { isPhoneRequest } from "@/lib/phone-access/secret";
import { isPhoneAccessSupported } from "@/lib/phone-access/service";

/**
 * Shared guard for /api/phone-access/* route handlers:
 * - 404 on Vercel (local-only feature)
 * - 403 when called from a paired phone (desktop only)
 * - 409 on mutations in demo mode
 */
export async function guardPhoneAccessRoute(
  request: Request,
  opts: { mutation?: boolean } = {}
): Promise<NextResponse | null> {
  if (!isPhoneAccessSupported()) {
    return NextResponse.json(
      { error: "Phone Access is only available on your computer." },
      { status: 404 }
    );
  }
  if (isPhoneRequest(request.headers)) {
    return NextResponse.json(
      { error: PHONE_BLOCKED_MESSAGE, phoneBlocked: true },
      { status: 403 }
    );
  }
  if (opts.mutation) {
    const demoBlocked = await demoGuard();
    if (demoBlocked) return demoBlocked;
  }
  return null;
}
