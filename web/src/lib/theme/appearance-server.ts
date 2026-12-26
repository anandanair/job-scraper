import { createSupabaseStaticClient } from "@/utils/supabase/server";
import { updateAppSettings } from "@/lib/supabase/queries";
import { readAppearanceFromSettings, type SavedAppearance, type ThemeMode } from "./appearance";
import type { PaletteId } from "./palettes";

/**
 * Reads only the saved appearance columns from `app_settings`.
 * Never throws: returns nulls when the database isn't ready or the migration is pending.
 */
export async function getSavedAppearance(): Promise<SavedAppearance> {
  try {
    const supabase = createSupabaseStaticClient();
    const { data, error } = await supabase
      .from("app_settings")
      .select("appearance_palette, appearance_mode")
      .order("updated_at", { ascending: false })
      .limit(1)
      .single();

    if (error) {
      return { palette: null, mode: null };
    }
    return readAppearanceFromSettings(data);
  } catch {
    return { palette: null, mode: null };
  }
}

export async function saveAppearance(patch: {
  palette?: PaletteId;
  mode?: ThemeMode;
}): Promise<SavedAppearance> {
  const payload: { appearance_palette?: PaletteId; appearance_mode?: ThemeMode } = {};
  if (patch.palette !== undefined) payload.appearance_palette = patch.palette;
  if (patch.mode !== undefined) payload.appearance_mode = patch.mode;

  const updated = await updateAppSettings(payload);
  return readAppearanceFromSettings(updated);
}
