import { NextResponse } from "next/server";
import { approvePairRequest, denyPairRequest } from "@/lib/phone-access/pairing";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import { toPublicDevice } from "@/lib/phone-access/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    name?: string;
  };

  if (body.action === "approve") {
    const result = approvePairRequest(id, body.name);
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 404 });
    }
    return NextResponse.json({ ok: true, device: toPublicDevice(result.device) });
  }

  if (body.action === "deny") {
    const denied = denyPairRequest(id);
    if (!denied) {
      return NextResponse.json(
        { error: "This pairing request already expired or was handled." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}
