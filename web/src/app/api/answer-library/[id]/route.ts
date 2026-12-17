import { NextResponse } from "next/server";
import { deleteLibraryEntry, sanitizeLibraryPatch, updateLibraryEntry } from "@/lib/screening/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/answer-library/[id] — edits a saved Q&A. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const patch = sanitizeLibraryPatch(await request.json().catch(() => ({})));
    if (patch.question !== undefined && !patch.question) {
      return NextResponse.json({ error: "A question is required" }, { status: 400 });
    }
    const entry = await updateLibraryEntry(id, patch);
    if (!entry) return NextResponse.json({ error: "Saved answer not found" }, { status: 404 });
    return NextResponse.json({ entry });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to update saved answer", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

/** DELETE /api/answer-library/[id] — linked question cards keep their text and just lose the link. */
export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    await deleteLibraryEntry(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to delete saved answer", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
