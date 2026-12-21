import fs from "fs";
import path from "path";
import { nativeTheme } from "electron";

/**
 * Colors of the startup loading screen and the window background. The web app reports its
 * resolved theme (light/dark plus the color theme's neutrals and primary) whenever it changes;
 * the shell saves it so the next launch's loading screen matches the app, with no flash at the
 * handoff. First launch falls back to the OS light/dark setting with the default color theme.
 */
export interface WindowTheme {
  dark: boolean;
  background: string;
  foreground: string;
  muted: string;
  primary: string;
}

const FILE_NAME = "window-theme.json";

/** Default color theme ("jade" in web/src/lib/theme/palettes.ts). */
const DEFAULT_LIGHT: WindowTheme = {
  dark: false,
  background: "#F3F6F4",
  foreground: "#16231E",
  muted: "#5D6D66",
  primary: "#0E8A65",
};
const DEFAULT_DARK: WindowTheme = {
  dark: true,
  background: "#1B2321",
  foreground: "#E7EEEA",
  muted: "#9BA9A3",
  primary: "#3DC896",
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Returns a clean theme, or null when the value isn't one (it comes from a web page or a file). */
export function parseWindowTheme(value: unknown): WindowTheme | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const colors = [v.background, v.foreground, v.muted, v.primary];
  if (typeof v.dark !== "boolean" || !colors.every((c) => typeof c === "string" && HEX.test(c))) {
    return null;
  }
  return {
    dark: v.dark,
    background: v.background as string,
    foreground: v.foreground as string,
    muted: v.muted as string,
    primary: v.primary as string,
  };
}

export function loadWindowTheme(metaDir: string): WindowTheme {
  try {
    const saved = parseWindowTheme(JSON.parse(fs.readFileSync(path.join(metaDir, FILE_NAME), "utf8")));
    if (saved) return saved;
  } catch {
    // first launch or unreadable: use the OS setting
  }
  return nativeTheme.shouldUseDarkColors ? DEFAULT_DARK : DEFAULT_LIGHT;
}

export function saveWindowTheme(metaDir: string, theme: WindowTheme): void {
  try {
    fs.writeFileSync(path.join(metaDir, FILE_NAME), JSON.stringify(theme));
  } catch (err) {
    console.error("[Shortlisted Desktop] Couldn't save the window theme:", err);
  }
}

export function sameWindowTheme(a: WindowTheme, b: WindowTheme): boolean {
  return (
    a.dark === b.dark &&
    a.background.toLowerCase() === b.background.toLowerCase() &&
    a.foreground.toLowerCase() === b.foreground.toLowerCase() &&
    a.muted.toLowerCase() === b.muted.toLowerCase() &&
    a.primary.toLowerCase() === b.primary.toLowerCase()
  );
}
