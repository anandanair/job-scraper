"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * App-wide theme state (light / dark / system). Sets the `dark` class on <html>,
 * which flips every semantic token in `app/globals.css`. Choice persists in localStorage.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
