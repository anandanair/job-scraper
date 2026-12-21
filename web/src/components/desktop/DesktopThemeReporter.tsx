"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";
import { usePalette } from "@/lib/theme/use-palette";

/**
 * Desktop app only: tells the Electron shell the app's resolved colors (light/dark and the
 * color theme) whenever they change. The shell saves them so its startup loading screen and
 * window background match the app on the next launch (desktop/src/windowTheme.ts).
 */
export function DesktopThemeReporter() {
  const { resolvedTheme } = useTheme();
  const { palette } = usePalette();

  useEffect(() => {
    const report = window.shortlistedDesktop?.reportTheme;
    if (!report || !resolvedTheme) return;
    // Read after the theme class / palette attribute have been applied to <html>.
    const frame = requestAnimationFrame(() => {
      const style = getComputedStyle(document.documentElement);
      const color = (name: string) => style.getPropertyValue(name).trim();
      report({
        dark: resolvedTheme === "dark",
        background: color("--background"),
        foreground: color("--foreground"),
        muted: color("--muted-foreground"),
        primary: color("--primary"),
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme, palette]);

  return null;
}
