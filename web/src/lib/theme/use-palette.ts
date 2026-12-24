"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PALETTE, PALETTE_STORAGE_KEY, isPaletteId, type PaletteId } from "./palettes";
import { persistAppearance } from "./appearance-client";

const CHANGE_EVENT = "shortlisted:palette-change";

function readPalette(): PaletteId {
  const attr = document.documentElement.getAttribute("data-palette");
  return isPaletteId(attr) ? attr : DEFAULT_PALETTE;
}

/** Applies a palette to the DOM and mirrors it in localStorage without saving to the database. */
export function applyPaletteLocally(next: PaletteId) {
  document.documentElement.setAttribute("data-palette", next);
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, next);
  } catch {
    // Storage unavailable (private mode): the choice still applies for this visit.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    // Another tab changed the palette: apply it here too.
    if (e.key === PALETTE_STORAGE_KEY && isPaletteId(e.newValue)) {
      document.documentElement.setAttribute("data-palette", e.newValue);
      onChange();
    }
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The active color theme, synced with the database and mirrored in localStorage. */
export function usePalette() {
  const palette = useSyncExternalStore(subscribe, readPalette, () => DEFAULT_PALETTE);

  const setPalette = useCallback((next: PaletteId) => {
    applyPaletteLocally(next);
    void persistAppearance({ palette: next });
  }, []);

  return { palette, setPalette };
}
