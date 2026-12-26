import "./load-env";
import fs from "fs";
import { workflowFlags, workflowJobForVisit } from "../src/lib/system/github-visit";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";

/** Tells the workflow on GitHub (scrape_jobs.yml) which one of its jobs makes the visit. */
async function main() {
  const flags = workflowFlags(await workflowJobForVisit(createSupabaseStaticClient())).join("\n");
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${flags}\n`);
  else console.log(flags);
}

main().catch((err) => {
  console.error("[ERROR] Couldn't read your search plan:", err);
  process.exit(1);
});
