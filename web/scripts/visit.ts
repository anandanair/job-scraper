import "./load-env";
import { isMoveInProgress } from "../src/lib/db/move/lock";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { runVisit } from "../src/lib/queue/visit";
import { isDataMovedAway } from "../src/lib/system/cloudGate";
import { runPendingMigrations } from "../src/lib/setup/runMigrations";
import { acquirePipelineLock, releasePipelineLock } from "../src/lib/system/pipeline-lock";
import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";

/**
 * One visit to the job sites: `npm run visit`. With `--now` it does as much as a visit may, whatever
 * the hour. Only this command runs visits for now; the daily search stays as it is until step 4 of
 * docs/phase-2-job-queue.md.
 */
async function main() {
  if (!isSupabaseConfigured()) return console.log("[Visit] No database is set up yet.");
  if (isMoveInProgress()) return console.log("[Visit] Your data is being moved to another database. Skipping this visit.");
  if (!acquirePipelineLock()) return console.log("[Visit] Shortlisted is already looking for jobs. Skipping this visit.");
  try {
    const supabase = createSupabaseStaticClient();
    if (await isDataMovedAway(supabase)) return;
    const migrated = await runPendingMigrations(supabase, true);
    if (!migrated.ok) throw new Error(`The database isn't up to date${migrated.reason ? `: ${migrated.reason}` : "."}`);
    if ((await isPausedForPlan(supabase)).paused) return;
    const summary = await runVisit(supabase, { hurry: process.argv.includes("--now") });
    console.log("[Visit] Done:", JSON.stringify(summary, null, 2));
  } finally {
    releasePipelineLock();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[Visit] Failed:", err);
    process.exit(1);
  });
