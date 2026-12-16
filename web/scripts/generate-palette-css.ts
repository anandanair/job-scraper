/**
 * Regenerates the palette block in src/app/globals.css from src/lib/theme/palettes.ts.
 * Usage: npm run theme:css
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paletteCss } from "../src/lib/theme/palettes";

const file = join(process.cwd(), "src", "app", "globals.css");
const css = readFileSync(file, "utf8");
const start = css.indexOf("/* <palettes>");
const endMarker = "/* </palettes> */";
const end = css.indexOf(endMarker);
if (start === -1 || end === -1) {
  console.error("Palette markers not found in globals.css");
  process.exit(1);
}
writeFileSync(file, css.slice(0, start) + paletteCss() + css.slice(end + endMarker.length));
console.log("✔ Palette CSS regenerated in src/app/globals.css");
