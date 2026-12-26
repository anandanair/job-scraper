import { describe, expect, it } from "vitest";
import vm from "node:vm";
import {
  appearanceInitScript,
  isThemeMode,
  readAppearanceFromSettings,
  THEME_MODE_STORAGE_KEY,
} from "./appearance";
import { DEFAULT_PALETTE, PALETTE_STORAGE_KEY } from "./palettes";

function runInitScript(
  saved: { palette: "jade" | "lagoon" | "berry" | "periwinkle" | "classic" | null; mode: "light" | "dark" | "system" | null },
  initialStorage: Record<string, string> = {},
) {
  const store = new Map(Object.entries(initialStorage));
  let attr: string | null = null;
  const ctx = {
    window: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    },
    document: {
      documentElement: {
        setAttribute: (name: string, val: string) => {
          if (name === "data-palette") attr = val;
        },
      },
    },
  };
  vm.runInNewContext(appearanceInitScript(saved), ctx);
  return { attr, storage: Object.fromEntries(store) };
}

describe("appearance helpers", () => {
  it("validates theme modes", () => {
    expect(isThemeMode("light")).toBe(true);
    expect(isThemeMode("dark")).toBe(true);
    expect(isThemeMode("system")).toBe(true);
    expect(isThemeMode("sepia")).toBe(false);
    expect(isThemeMode(null)).toBe(false);
    expect(isThemeMode(undefined)).toBe(false);
  });

  it("extracts valid appearance settings and ignores invalid values", () => {
    expect(readAppearanceFromSettings(null)).toEqual({ palette: null, mode: null });
    expect(
      readAppearanceFromSettings({ appearance_palette: "berry", appearance_mode: "dark" }),
    ).toEqual({ palette: "berry", mode: "dark" });
    expect(
      readAppearanceFromSettings({ appearance_palette: "neon", appearance_mode: "auto" }),
    ).toEqual({ palette: null, mode: null });
  });

  it("applies server values over localStorage before first paint", () => {
    const res = runInitScript(
      { palette: "lagoon", mode: "dark" },
      { [PALETTE_STORAGE_KEY]: "berry", [THEME_MODE_STORAGE_KEY]: "light" },
    );
    expect(res.attr).toBe("lagoon");
    expect(res.storage[PALETTE_STORAGE_KEY]).toBe("lagoon");
    expect(res.storage[THEME_MODE_STORAGE_KEY]).toBe("dark");
  });

  it("falls back to localStorage when server has no saved choice yet", () => {
    const res = runInitScript(
      { palette: null, mode: null },
      { [PALETTE_STORAGE_KEY]: "periwinkle", [THEME_MODE_STORAGE_KEY]: "dark" },
    );
    expect(res.attr).toBe("periwinkle");
    expect(res.storage[PALETTE_STORAGE_KEY]).toBe("periwinkle");
    expect(res.storage[THEME_MODE_STORAGE_KEY]).toBe("dark");
  });

  it("falls back to default palette when both server and localStorage are empty or invalid", () => {
    const res = runInitScript(
      { palette: null, mode: null },
      { [PALETTE_STORAGE_KEY]: "unknown-palette" },
    );
    expect(res.attr).toBe(DEFAULT_PALETTE);
  });
});
