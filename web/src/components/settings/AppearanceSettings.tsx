"use client";

import { useTheme } from "next-themes";
import { Check } from "lucide-react";
import { THEME_OPTIONS, useHydrated } from "@/components/ThemeToggle";

/** Mini app mock rendered with the real tokens of one theme (scoped via .light / .dark). */
function ThemePreview({ mode }: { mode: "light" | "dark" }) {
  return (
    <div className={`${mode} h-full w-full bg-background p-2.5`}>
      <div className="flex h-full flex-col gap-1.5 rounded-md border border-border bg-card p-2 shadow-xs">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-xs bg-inverse" />
          <span className="h-1.5 w-10 rounded-full bg-foreground/80" />
        </div>
        <span className="h-1.5 w-16 rounded-full bg-muted-foreground/50" />
        <span className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        <div className="mt-auto flex items-center gap-1">
          <span className="h-3 w-8 rounded-sm bg-primary" />
          <span className="h-3 w-6 rounded-sm bg-success-soft ring-1 ring-success-border" />
        </div>
      </div>
    </div>
  );
}

/**
 * Settings → Appearance. Theme is a per-browser preference (localStorage via next-themes),
 * so it applies instantly and is not part of the saved settings form.
 */
export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const hydrated = useHydrated();

  return (
    <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">Theme</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Choose how JobTrack looks. System follows your device setting. Saved in this browser.
        </p>
      </div>

      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
          const selected = hydrated && theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setTheme(value)}
              className={`group overflow-hidden rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                selected
                  ? "border-primary ring-2 ring-primary/20"
                  : "border-border hover:border-border-strong"
              }`}
            >
              <div className="h-24 border-b border-border">
                {value === "system" ? (
                  <div className="grid h-full grid-cols-2">
                    <ThemePreview mode="light" />
                    <ThemePreview mode="dark" />
                  </div>
                ) : (
                  <ThemePreview mode={value} />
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
    </div>
  );
}
