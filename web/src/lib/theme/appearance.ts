import { DEFAULT_PALETTE, PALETTE_IDS, PALETTE_STORAGE_KEY, isPaletteId, type PaletteId } from "./palettes";

export const THEME_MODES = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const DEFAULT_THEME_MODE: ThemeMode = "system";
/** Default localStorage key used by `next-themes`. */
export const THEME_MODE_STORAGE_KEY = "theme";

export interface SavedAppearance {
  palette: PaletteId | null;
  mode: ThemeMode | null;
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

/** Extracts validated palette & mode from an `app_settings` row (or any partial record). */
export function readAppearanceFromSettings(
  row: { appearance_palette?: unknown; appearance_mode?: unknown } | null | undefined,
): SavedAppearance {
  return {
    palette: isPaletteId(row?.appearance_palette) ? row.appearance_palette : null,
    mode: isThemeMode(row?.appearance_mode) ? row.appearance_mode : null,
  };
}

/**
 * Inline script for `<head>`: applies the saved color theme (and mirrors saved mode into
 * localStorage for `next-themes`) before first paint so there is no flash on load.
 *
 * When the database has a value, it wins and updates localStorage.
 * When the database has null (not saved yet), localStorage is kept so the browser's
 * existing choice survives until AppearanceSync seeds the database.
 */
export function appearanceInitScript(saved: SavedAppearance): string {
  const serverPalette = JSON.stringify(saved.palette);
  const serverMode = JSON.stringify(saved.mode);
  const paletteKey = JSON.stringify(PALETTE_STORAGE_KEY);
  const modeKey = JSON.stringify(THEME_MODE_STORAGE_KEY);
  const paletteIds = JSON.stringify(PALETTE_IDS);
  const defaultPalette = JSON.stringify(DEFAULT_PALETTE);

  return `(function(){try{var s=window.localStorage;var sp=${serverPalette};var p=sp;if(p){s.setItem(${paletteKey},p)}else{p=s.getItem(${paletteKey});if(${paletteIds}.indexOf(p)<0)p=${defaultPalette}}document.documentElement.setAttribute("data-palette",p);var sm=${serverMode};if(sm){s.setItem(${modeKey},sm)}}catch(e){}})();`;
}
