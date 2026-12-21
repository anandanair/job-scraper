import "./load-env";

import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";
import { runPendingMigrations } from "../src/lib/setup/runMigrations";

/**
 * Applies pending database migrations.
 *
 * Run by every automation workflow before it touches the database, so cloud-only
 * users (who never launch the app locally) still receive schema updates.
 *
 * Exits non-zero when migrations remain outstanding, which fails the workflow
 * loudly instead of letting the scraper run against a stale schema.
 */
async function main() {
  console.log("=== Shortlisted: Database Migration Check ===");

  if (!isSupabaseConfigured()) {
    console.error("[ERROR] No database is set up. Finish setup in Shortlisted first (or set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).");
    process.exit(1);
  }

  const supabase = createSupabaseStaticClient();
  const result = await runPendingMigrations(supabase, true);

  if (result.appliedCount > 0) {
    console.log(`[OK] Applied ${result.appliedCount} migration(s).`);
  }

  if (result.ok) {
    console.log("[OK] Database schema is up to date.");
    return;
  }

  console.error(`[ERROR] ${result.remaining} migration(s) still pending.`);
  if (result.reason) console.error(`        ${result.reason}`);
  process.exit(1);
}

main().catch((error) => {
  console.error("[ERROR] Migration check failed:", error?.message || error);
  process.exit(1);
});
