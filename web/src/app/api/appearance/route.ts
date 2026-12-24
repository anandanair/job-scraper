import { NextResponse } from "next/server";
import { getSavedAppearance, saveAppearance } from "@/lib/theme/appearance-server";
import { isThemeMode, type ThemeMode } from "@/lib/theme/appearance";
import { isPaletteId, type PaletteId } from "@/lib/theme/palettes";

export async function GET() {
  const appearance = await getSavedAppearance();
  return NextResponse.json(appearance);
}

export async function PATCH(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const body = raw as Record<string, unknown>;
  const patch: { palette?: PaletteId; mode?: ThemeMode } = {};

  if (body.palette !== undefined) {
    if (!isPaletteId(body.palette)) {
      return NextResponse.json({ error: "Unknown color theme" }, { status: 400 });
    }
    patch.palette = body.palette;
  }

  if (body.mode !== undefined) {
    if (!isThemeMode(body.mode)) {
      return NextResponse.json({ error: "Unknown light/dark mode" }, { status: 400 });
    }
    patch.mode = body.mode;
  }

  if (patch.palette === undefined && patch.mode === undefined) {
    return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  }

  try {
    const saved = await saveAppearance(patch);
    return NextResponse.json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const missingColumn = /appearance_(palette|mode)/i.test(message) && /does not exist|schema cache/i.test(message);
    if (missingColumn) {
      return NextResponse.json(
        { error: "Update your database first to save your theme across devices." },
        { status: 409 },
      );
    }
    console.error("PATCH /api/appearance error:", err);
    return NextResponse.json({ error: "Failed to save theme" }, { status: 500 });
  }
}
