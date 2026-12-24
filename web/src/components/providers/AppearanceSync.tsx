"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import {
  DEFAULT_THEME_MODE,
  THEME_MODE_STORAGE_KEY,
  isThemeMode,
  type SavedAppearance,
  type ThemeMode,
} from "@/lib/theme/appearance";
import { DEFAULT_PALETTE, PALETTE_STORAGE_KEY, isPaletteId, type PaletteId } from "@/lib/theme/palettes";
import { applyPaletteLocally } from "@/lib/theme/use-palette";
import { hasPendingAppearanceSave, persistAppearance } from "@/lib/theme/appearance-client";

const FOCUS_REFETCH_COOLDOWN_MS = 3000;

function readStoredPalette(): PaletteId {
  try {
    const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (isPaletteId(raw)) return raw;
  } catch {
    // Storage unavailable.
  }
  return DEFAULT_PALETTE;
}

function readStoredMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (isThemeMode(raw)) return raw;
  } catch {
    // Storage unavailable.
  }
  return DEFAULT_THEME_MODE;
}

/**
 * Keeps the browser's color theme and light/dark/system mode in sync with the database:
 * - On first load: applies the server's saved choice (already painted by the <head> script).
 *   If the database has no saved choice yet (first upgrade), seeds it once from this browser.
 * - On tab focus / return: fetches `/api/appearance` so changes from another device apply.
 */
export function AppearanceSync({ initial }: { initial: SavedAppearance }) {
  const { theme, setTheme } = useTheme();
  const seededRef = useRef(false);
  const lastFetchRef = useRef(0);
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  // Apply initial DB values or seed missing ones once on mount.
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;

    const seedPatch: { palette?: PaletteId; mode?: ThemeMode } = {};

    if (initial.palette) {
      applyPaletteLocally(initial.palette);
    } else {
      seedPatch.palette = readStoredPalette();
    }

    if (initial.mode) {
      if (themeRef.current !== initial.mode) {
        setTheme(initial.mode);
      }
    } else {
      seedPatch.mode = readStoredMode();
    }

    if (seedPatch.palette !== undefined || seedPatch.mode !== undefined) {
      void persistAppearance(seedPatch, { silent: true });
    }
  }, [initial.mode, initial.palette, setTheme]);

  // Re-sync from DB when returning to this tab/window.
  useEffect(() => {
    const syncFromServer = async () => {
      if (hasPendingAppearanceSave()) return;
      const now = Date.now();
      if (now - lastFetchRef.current < FOCUS_REFETCH_COOLDOWN_MS) return;
      lastFetchRef.current = now;

      try {
        const res = await fetch("/api/appearance", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as SavedAppearance;
        // Skip applying if the user started saving a newer choice while this request was in flight.
        if (hasPendingAppearanceSave()) return;

        if (isPaletteId(data.palette)) {
          const currentAttr = document.documentElement.getAttribute("data-palette");
          if (currentAttr !== data.palette) {
            applyPaletteLocally(data.palette);
          }
        }

        if (isThemeMode(data.mode) && themeRef.current !== data.mode) {
          setTheme(data.mode);
        }
      } catch {
        // Ignore offline/network errors on background focus sync.
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncFromServer();
      }
    };

    window.addEventListener("focus", syncFromServer);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", syncFromServer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [setTheme]);

  return null;
}
