"use client";

import type { CSSProperties } from "react";
import { Check, Flame } from "lucide-react";
import { THEME_OPTIONS, useHydrated } from "@/components/ThemeToggle";
import { useAppTheme } from "@/lib/theme/appearance-client";
import { PALETTES, type Palette } from "@/lib/theme/palettes";
import { usePalette } from "@/lib/theme/use-palette";
import { SettingsSectionHeader } from "./SettingsPrimitives";

/** Mini app mock in the active color theme (scoped via .light / .dark). */
function ModePreview({ mode }: { mode: "light" | "dark" }) {
  return (
    <div className={`${mode} h-full w-full bg-background p-2.5`}>
      <div className="flex h-full flex-col gap-1.5 rounded-md border border-border bg-card p-2 shadow-xs">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-xs bg-primary" />
          <span className="h-1.5 w-10 rounded-full bg-foreground/80" />
        </div>
        <span className="h-1.5 w-16 rounded-full bg-muted-foreground/50" />
        <span className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        <div className="mt-auto flex items-center gap-1">
          <span className="h-3 w-8 rounded-sm bg-primary" />
          <span className="size-3 rounded-full bg-streak" />
        </div>
      </div>
    </div>
  );
}

/** Swatch of one palette in one mode, drawn from its own colors (not the active theme). */
function PaletteSwatch({ palette, mode }: { palette: Palette; mode: "light" | "dark" }) {
  const c = palette[mode];
  return (
    <div className="flex h-full flex-1 flex-col justify-between p-2.5" style={{ backgroundColor: c.background } as CSSProperties}>
      <div className="flex items-center gap-1.5 rounded-md p-1.5" style={{ backgroundColor: c.card }}>
        <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: c.foreground, opacity: 0.75 }} />
      </div>
      <div className="flex items-center gap-1.5">
        <span className="h-3.5 w-9 rounded" style={{ backgroundColor: c.primary }} />
        <Flame className="size-3.5" style={{ color: c.streak, fill: c.streak }} />
      </div>
    </div>
  );
}

/**
 * Settings → Appearance. Color theme and light/dark apply right away and save to
 * the database so they stay in sync across browsers, devices, and updates.
 */
export function AppearanceSettings() {
  const { theme, setTheme } = useAppTheme();
  const { palette, setPalette } = usePalette();
  const hydrated = useHydrated();

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Appearance"
        description="Choose a color theme and light or dark mode. Changes apply right away and stay in sync across your browsers and devices."
      />
      <section className="bg-card rounded-2xl shadow-xs border border-border p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">Color theme</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pick the colors you enjoy opening every day. Each one works in light and dark.
          </p>
        </div>

        <div role="radiogroup" aria-label="Color theme" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PALETTES.map((p) => {
            const selected = hydrated && palette === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setPalette(p.id)}
                className={`overflow-hidden rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                  selected ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-border-strong"
                }`}
              >
                <div className="flex h-20 border-b border-border">
                  <PaletteSwatch palette={p} mode="light" />
                  <PaletteSwatch palette={p} mode="dark" />
                </div>
                <div className="flex items-start justify-between gap-2 px-3 py-2.5">
                  <span>
                    <span className="block text-sm font-semibold text-foreground">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">{p.description}</span>
                  </span>
                  {selected && (
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-3" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">Light or dark</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            System follows your device setting. You can also flip it with the sun/moon button in the top bar.
          </p>
        </div>

        <div role="radiogroup" aria-label="Light or dark" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const selected = hydrated && theme === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(value)}
                className={`overflow-hidden rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                  selected ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-border-strong"
                }`}
              >
                <div className="h-24 border-b border-border">
                  {value === "system" ? (
                    <div className="grid h-full grid-cols-2">
                      <ModePreview mode="light" />
                      <ModePreview mode="dark" />
                    </div>
                  ) : (
                    <ModePreview mode={value} />
                  )}
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Icon className="size-4 text-muted-foreground" />
                    {label}
                  </span>
                  {selected && (
                    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-3" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
