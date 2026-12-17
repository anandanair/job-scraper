import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PALETTE, PALETTES, isPaletteId, paletteCss } from "./palettes";

describe("palettes", () => {
  it("globals.css contains the generated palette CSS (run `npm run theme:css` if this fails)", () => {
    // Normalize line endings: Windows checkouts may use CRLF.
    const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8").replace(/\r\n/g, "\n");
    expect(css).toContain(paletteCss());
  });

  it("has unique ids and includes the default palette", () => {
    const ids = PALETTES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(isPaletteId(DEFAULT_PALETTE)).toBe(true);
    expect(isPaletteId("nope")).toBe(false);
  });
});
