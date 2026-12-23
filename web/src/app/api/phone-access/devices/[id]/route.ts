import { NextResponse } from "next/server";
import { guardPhoneAccessRoute } from "@/lib/phone-access/route-guard";
import {
  renamePairedDevice,
  revokePairedDevice,
  toPublicDevice,
} from "@/lib/phone-access/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { name?: string };
  if (typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "Enter a name for this phone." }, { status: 400 });
  }
  const updated = renamePairedDevice(id, body.name);
  if (!updated) {
    return NextResponse.json({ error: "Paired phone not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, device: toPublicDevice(updated) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await guardPhoneAccessRoute(request, { mutation: true });
  if (blocked) return blocked;
  const { id } = await context.params;
  const removed = revokePairedDevice(id);
  if (!removed) {
    return NextResponse.json({ error: "Paired phone not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
