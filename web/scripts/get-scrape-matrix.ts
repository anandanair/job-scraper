import fs from "fs";
import path from "path";
import dotenv from "dotenv";

// 1. Load env files across monorepo locations (no-op on CI, where secrets come from the workflow `env:`)
const webEnv = path.resolve(process.cwd(), ".env.local");
const rootEnv = path.resolve(process.cwd(), "..", ".env");

if (fs.existsSync(webEnv)) dotenv.config({ path: webEnv });
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import { loadScraperSettings } from "../src/lib/scraper";

/**
 * Scrape Matrix Resolver
 *
 * Reads the active scraping sources and queries from Supabase `app_settings` and emits
 * `include_*` flags that `.github/workflows/scrape_jobs.yml` uses to decide which
 * per-source scraper jobs to launch.
 *
 * Writes `key=value` lines to `$GITHUB_OUTPUT` on CI, or to stdout when run locally.
 *
 * Run it via `npm run get-scrape-matrix` (cwd = `web/`). tsx only reads `tsconfig.json`
 * from the current working directory, so launching it from the repo root (e.g. `npx tsx -e`)
 * leaves the `@/*` path alias used throughout `src/lib` unresolved.
 */
async function main() {
  const supabase = createSupabaseStaticClient();
  const settings = await loadScraperSettings(supabase);

  const hasLinkedin =
    settings.scrapingSources.includes("linkedin") && settings.linkedinQueries.length > 0;
  const hasCf =
    settings.scrapingSources.includes("careers_future") &&
    (settings.careersFutureQueries.length > 0 || settings.linkedinQueries.length > 0);
  const hasAts =
    settings.scrapingSources.includes("ats") && (settings.targetAtsCompanies || []).length > 0;
  const hasRemoteOk = settings.scrapingSources.includes("remote_ok");

  const out = [
    `include_linkedin=${hasLinkedin}`,
    `include_careers_future=${hasCf}`,
    `include_ats=${hasAts}`,
    `include_remote_ok=${hasRemoteOk}`,
  ].join("\n");

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, out + "\n");
  } else {
    console.log(out);
  }
}

main().catch((err) => {
  console.error("[ERROR] Failed to resolve scrape matrix:", err);
  process.exit(1);
});
