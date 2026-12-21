/**
 * Color themes (palettes). Source of truth for the palette CSS in app/globals.css.
 *
 * A palette sets the neutrals, the primary (brand) color and the streak (habit) color
 * for light and dark mode. Status colors (success, warning, danger, info, ...) are
 * shared by all palettes and live in globals.css directly.
 *
 * After editing values here run `npm run theme:css` to regenerate the CSS block;
 * `palettes.test.ts` fails if globals.css is out of date.
 */

export type PaletteId = "jade" | "lagoon" | "berry" | "periwinkle" | "classic";

export const DEFAULT_PALETTE: PaletteId = "jade";
export const PALETTE_STORAGE_KEY = "shortlisted-palette";

type ModeColors = {
  background: string;
  card: string;
  raised: string;
  border: string;
  borderStrong: string;
  foreground: string;
  foregroundSecondary: string;
  mutedForeground: string;
  subtle: string;
  primary: string;
  primaryForeground: string;
  primarySoft: string;
  primarySoftForeground: string;
  primaryBorder: string;
  /** Habit color: streaks, flames, daily-goal moments. */
  streak: string;
  streakForeground: string;
  streakSoft: string;
  streakSoftForeground: string;
};

export type Palette = {
  id: PaletteId;
  name: string;
  description: string;
  light: ModeColors;
  dark: ModeColors;
};

export const PALETTES: Palette[] = [
  {
    id: "jade",
    name: "Fresh Start",
    description: "Green and marigold. Calm and steady.",
    light: {
      background: "#F3F6F4",
      card: "#FFFFFF",
      raised: "#E8EEEA",
      border: "#DAE3DD",
      borderStrong: "#C3CFC8",
      foreground: "#16231E",
      foregroundSecondary: "#33433C",
      mutedForeground: "#5D6D66",
      subtle: "#8C9993",
      primary: "#0E8A65",
      primaryForeground: "#FFFFFF",
      primarySoft: "#E2F3EB",
      primarySoftForeground: "#0A6A4E",
      primaryBorder: "#B5E0CD",
      streak: "#E89A00",
      streakForeground: "#2B1C00",
      streakSoft: "#FFF2D3",
      streakSoftForeground: "#8A5800",
    },
    dark: {
      background: "#1B2321",
      card: "#232D2A",
      raised: "#2B3633",
      border: "#34413D",
      borderStrong: "#44524D",
      foreground: "#E7EEEA",
      foregroundSecondary: "#C6D2CC",
      mutedForeground: "#9BA9A3",
      subtle: "#74837D",
      primary: "#3DC896",
      primaryForeground: "#0D1F18",
      primarySoft: "#3DC89624",
      primarySoftForeground: "#86E2C0",
      primaryBorder: "#3DC8964D",
      streak: "#FFC340",
      streakForeground: "#2B1C00",
      streakSoft: "#FFC34024",
      streakSoftForeground: "#FFD983",
    },
  },
  {
    id: "lagoon",
    name: "Clear Skies",
    description: "Lagoon blue with a coral spark. Light and trustworthy.",
    light: {
      background: "#F2F6F9",
      card: "#FFFFFF",
      raised: "#E7EEF4",
      border: "#D8E2EA",
      borderStrong: "#C1CEDA",
      foreground: "#132333",
      foregroundSecondary: "#30455A",
      mutedForeground: "#5A6E82",
      subtle: "#8A9AAA",
      primary: "#0A7EAA",
      primaryForeground: "#FFFFFF",
      primarySoft: "#E0F1F8",
      primarySoftForeground: "#075E80",
      primaryBorder: "#B1DBEC",
      streak: "#F2643F",
      streakForeground: "#FFFFFF",
      streakSoft: "#FFE8E1",
      streakSoftForeground: "#A9391C",
    },
    dark: {
      background: "#1A2430",
      card: "#212D3A",
      raised: "#293746",
      border: "#324152",
      borderStrong: "#405165",
      foreground: "#E6EDF4",
      foregroundSecondary: "#C2CEDA",
      mutedForeground: "#96A5B4",
      subtle: "#6F8091",
      primary: "#4BB9E6",
      primaryForeground: "#0A1B26",
      primarySoft: "#4BB9E626",
      primarySoftForeground: "#8FD4F1",
      primaryBorder: "#4BB9E64D",
      streak: "#FF8A6B",
      streakForeground: "#2A0D05",
      streakSoft: "#FF8A6B26",
      streakSoftForeground: "#FFB6A2",
    },
  },
  {
    id: "berry",
    name: "Bold & Playful",
    description: "Raspberry and sunshine yellow. Full of energy.",
    light: {
      background: "#F9F6F8",
      card: "#FFFFFF",
      raised: "#F1EBEF",
      border: "#E6DDE3",
      borderStrong: "#D2C5CD",
      foreground: "#291A24",
      foregroundSecondary: "#493541",
      mutedForeground: "#755F6B",
      subtle: "#9F8C96",
      primary: "#CC2F68",
      primaryForeground: "#FFFFFF",
      primarySoft: "#FCE6EE",
      primarySoftForeground: "#A11F50",
      primaryBorder: "#F4BCD0",
      streak: "#E8AE00",
      streakForeground: "#2B2000",
      streakSoft: "#FFF4CC",
      streakSoftForeground: "#856300",
    },
    dark: {
      background: "#231C21",
      card: "#2C242A",
      raised: "#352C33",
      border: "#3F353D",
      borderStrong: "#4E424B",
      foreground: "#F2E9EE",
      foregroundSecondary: "#D6C8D0",
      mutedForeground: "#A897A1",
      subtle: "#7F6F78",
      primary: "#FF6E9C",
      primaryForeground: "#2A0E18",
      primarySoft: "#FF6E9C26",
      primarySoftForeground: "#FFA6C2",
      primaryBorder: "#FF6E9C4D",
      streak: "#FFD043",
      streakForeground: "#2B2000",
      streakSoft: "#FFD04324",
      streakSoftForeground: "#FFE18C",
    },
  },
  {
    id: "periwinkle",
    name: "Soft Periwinkle",
    description: "Gentle blue-violet with tangerine streaks.",
    light: {
      background: "#F4F5FB",
      card: "#FFFFFF",
      raised: "#EBEDF8",
      border: "#DDE0EF",
      borderStrong: "#C7CBE2",
      foreground: "#1B1E33",
      foregroundSecondary: "#3A3F5C",
      mutedForeground: "#636988",
      subtle: "#9196B2",
      primary: "#5A67E8",
      primaryForeground: "#FFFFFF",
      primarySoft: "#ECEEFD",
      primarySoftForeground: "#3E4AC4",
      primaryBorder: "#C8CDFA",
      streak: "#F58F12",
      streakForeground: "#2B1700",
      streakSoft: "#FFF0DB",
      streakSoftForeground: "#965300",
    },
    dark: {
      background: "#1E2030",
      card: "#262939",
      raised: "#2E3244",
      border: "#373B50",
      borderStrong: "#464B63",
      foreground: "#E8E9F3",
      foregroundSecondary: "#C8CADD",
      mutedForeground: "#9C9FB8",
      subtle: "#74789A",
      primary: "#8C96FF",
      primaryForeground: "#14173A",
      primarySoft: "#8C96FF26",
      primarySoftForeground: "#B6BDFF",
      primaryBorder: "#8C96FF4D",
      streak: "#FFB04A",
      streakForeground: "#2B1700",
      streakSoft: "#FFB04A24",
      streakSoftForeground: "#FFD08F",
    },
  },
  {
    id: "classic",
    name: "Classic",
    description: "The original indigo on cool gray.",
    light: {
      background: "#F8FAFC",
      card: "#FFFFFF",
      raised: "#F1F5F9",
      border: "#E2E8F0",
      borderStrong: "#CBD5E1",
      foreground: "#0F172A",
      foregroundSecondary: "#334155",
      mutedForeground: "#64748B",
      subtle: "#94A3B8",
      primary: "#4F46E5",
      primaryForeground: "#FFFFFF",
      primarySoft: "#EEF2FF",
      primarySoftForeground: "#4338CA",
      primaryBorder: "#C7D2FE",
      streak: "#D97706",
      streakForeground: "#FFFFFF",
      streakSoft: "#FFFBEB",
      streakSoftForeground: "#B45309",
    },
    dark: {
      background: "#1B2130",
      card: "#232A3A",
      raised: "#2B3346",
      border: "#353E52",
      borderStrong: "#445068",
      foreground: "#E6E9F0",
      foregroundSecondary: "#C5CBD8",
      mutedForeground: "#99A2B4",
      subtle: "#717B8F",
      primary: "#818CF8",
      primaryForeground: "#0F1330",
      primarySoft: "#818CF829",
      primarySoftForeground: "#A5B4FC",
      primaryBorder: "#818CF84D",
      streak: "#FBBF24",
      streakForeground: "#2B1C00",
      streakSoft: "#FBBF2426",
      streakSoftForeground: "#FCD34D",
    },
  },
];

export const PALETTE_IDS = PALETTES.map((p) => p.id);

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === "string" && (PALETTE_IDS as string[]).includes(value);
}

/**
 * Inline script for <head>: applies the saved palette before first paint (no flash).
 * Mirrors usePalette() in use-palette.ts.
 */
export const PALETTE_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(
  PALETTE_STORAGE_KEY,
)});if(${JSON.stringify(PALETTE_IDS)}.indexOf(p)<0)p=${JSON.stringify(DEFAULT_PALETTE)};document.documentElement.setAttribute("data-palette",p)}catch(e){}})();`;

function modeVars(c: ModeColors, mode: "light" | "dark"): Record<string, string> {
  return {
    "--background": c.background,
    "--card": c.card,
    "--card-foreground": c.foreground,
    "--popover": c.card,
    "--popover-foreground": c.foreground,
    "--muted": mode === "light" ? c.background : `color-mix(in oklab, ${c.card}, ${c.raised})`,
    "--surface-raised": c.raised,
    "--secondary": c.raised,
    "--secondary-foreground": c.foreground,
    "--accent": c.raised,
    "--accent-foreground": c.foreground,
    "--border": c.border,
    "--border-strong": c.borderStrong,
    "--input": c.borderStrong,
    "--foreground": c.foreground,
    "--foreground-secondary": c.foregroundSecondary,
    "--muted-foreground": c.mutedForeground,
    "--subtle-foreground": c.subtle,
    "--primary": c.primary,
    "--primary-foreground": c.primaryForeground,
    "--primary-soft": c.primarySoft,
    "--primary-soft-foreground": c.primarySoftForeground,
    "--primary-border": c.primaryBorder,
    "--ring": c.primary,
    "--inverse": c.foreground,
    "--inverse-foreground": c.card,
    "--inverse-hover": c.foregroundSecondary,
    "--streak": c.streak,
    "--streak-foreground": c.streakForeground,
    "--streak-soft": c.streakSoft,
    "--streak-soft-foreground": c.streakSoftForeground,
    "--streak-border": `color-mix(in oklab, ${c.streak} ${mode === "light" ? 35 : 30}%, transparent)`,
  };
}

const block = (selector: string, vars: Record<string, string>) =>
  `${selector} {\n${Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n")}\n}`;

export const PALETTE_CSS_START = "/* <palettes> generated from src/lib/theme/palettes.ts — run `npm run theme:css` */";
export const PALETTE_CSS_END = "/* </palettes> */";

/**
 * CSS for every palette. The default palette also applies with no data-palette attribute.
 * `.light` / `.dark` subtrees (paper previews, consoles) keep the page's palette.
 */
export function paletteCss(): string {
  const parts = PALETTES.map((p) => {
    const sel = `[data-palette="${p.id}"]`;
    const isDefault = p.id === DEFAULT_PALETTE;
    const lightSel = [isDefault ? ":root, .light" : "", `${sel}, ${sel} .light`].filter(Boolean).join(",\n");
    const darkSel = [isDefault ? ".dark" : "", `${sel}.dark, ${sel} .dark`].filter(Boolean).join(",\n");
    return `/* ${p.name} */\n${block(lightSel, modeVars(p.light, "light"))}\n${block(darkSel, modeVars(p.dark, "dark"))}`;
  });
  return [PALETTE_CSS_START, ...parts, PALETTE_CSS_END].join("\n\n");
}
