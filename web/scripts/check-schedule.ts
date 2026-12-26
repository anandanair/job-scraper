import "./load-env";
import fs from "fs";
import { decideGithubVisit } from "../src/lib/system/github-visit";
import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";

/** Tells the workflow on GitHub (scrape_jobs.yml, every hour) whether to look for jobs now. */
async function main() {
  const byHand = process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || process.argv.includes("--force");
  const { run, reason } = isSupabaseConfigured()
    ? await decideGithubVisit(createSupabaseStaticClient(), { byHand })
    : { run: false, reason: "No database is set up." };
  console.log(`${run ? "Looking for jobs" : "Skipping this hour"}: ${reason}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `should_run=${run}\nreason=${reason}\n`);
}

main().catch((err) => {
  console.error("[ERROR] Couldn't decide whether to look for jobs. The next hour tries again.", err);
  process.exit(1);
});
