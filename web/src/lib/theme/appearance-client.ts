"use client";

import { useCallback } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import type { PaletteId } from "./palettes";
import type { SavedAppearance, ThemeMode } from "./appearance";

const SAVE_TOAST_ID = "appearance-save-error";
let inFlightSaves = 0;

export function hasPendingAppearanceSave(): boolean {
  return inFlightSaves > 0;
}

/**
 * Saves palette and/or light/dark mode to the database (`PATCH /api/appearance`).
 * Silent mode is used for one-time first-upgrade seeding so a pending migration
 * never pops an error toast on page load.
 */
export async function persistAppearance(
  patch: { palette?: PaletteId; mode?: ThemeMode },
  options: { silent?: boolean } = {},
): Promise<SavedAppearance | null> {
  inFlightSaves += 1;
  try {
    const res = await fetch("/api/appearance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });

    if (!res.ok) {
      if (!options.silent) {
        let detail = "Your choice still applies in this browser.";
        try {
          const body = (await res.json()) as { error?: string };
          if (body.error) detail = body.error;
        } catch {
          // Keep default detail.
        }
        toast.error("Couldn't save theme", { id: SAVE_TOAST_ID, description: detail });
      }
      return null;
    }

    return (await res.json()) as SavedAppearance;
  } catch {
    if (!options.silent) {
      toast.error("Couldn't save theme", {
        id: SAVE_TOAST_ID,
        description: "Your choice still applies in this browser.",
      });
    }
    return null;
  } finally {
    inFlightSaves = Math.max(0, inFlightSaves - 1);
  }
}

/**
 * Like `useTheme()` from `next-themes`, but also persists user-initiated changes to the database.
 */
export function useAppTheme() {
  const ctx = useTheme();
  const setTheme = useCallback(
    (next: ThemeMode) => {
      ctx.setTheme(next);
      void persistAppearance({ mode: next });
    },
    [ctx],
  );

  return { ...ctx, setTheme };
}
