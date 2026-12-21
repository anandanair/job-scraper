/**
 * Headless smoke test for demo mode (no UI).
 *
 *   npx tsx scripts/demo-smoke.ts
 *
 * Uses a temporary data folder. Checks: the demo database host starts in its own folder and
 * fills with sample data; the app's normal clients reach the demo only inside a demo-profile
 * call and the real database otherwise; changes stay on their own side; reset puts the
 * sample data back; both hosts shut down.
 */
import fs from "fs";
import os from "os";
import path from "path";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-demo-smoke-"));
process.env.SHORTLISTED_DATA_DIR = dataDir;
process.env.SHORTLISTED_DB_MODE = "local";
process.env.SHORTLISTED_DB_HOST_IDLE_MS = "6000";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAILED: ${message}`);
}

async function main(): Promise<void> {
  const { enableDemo, resetDemo, releaseDemo } = await import("../src/lib/demo/service");
  const { runWithProfile } = await import("../src/lib/demo/profile");
  const { createSupabaseStaticClient } = await import("../src/utils/supabase/server");
  const { shutdownDbHost } = await import("../src/lib/db/local/hostClient");
  const { getLocalDbDir } = await import("../src/lib/db/local/paths");

  const started = Date.now();
  await enableDemo();
  console.log(`demo ready in ${Date.now() - started} ms`);
  assert(fs.existsSync(getLocalDbDir("demo")), "demo database folder exists");
  assert(getLocalDbDir("demo") !== getLocalDbDir("real"), "demo uses its own folder");

  const client = createSupabaseStaticClient();
  const countJobs = async () => {
    const { count, error } = await client.from("jobs").select("job_id", { count: "exact", head: true });
    assert(!error, `count jobs: ${error?.message}`);
    return count ?? 0;
  };

  const demoJobs = await runWithProfile("demo", countJobs);
  const realJobs = await countJobs();
  console.log(`jobs: demo=${demoJobs} real=${realJobs}`);
  assert(demoJobs > 60, "demo has sample jobs");
  assert(realJobs === 0, "real database has none of the sample jobs");

  // Writes stay on their own side.
  const { error: realInsert } = await client.from("jobs").insert({ job_id: "smoke-real-1", company: "Real Co", job_title: "Real job" });
  assert(!realInsert, `insert into real: ${realInsert?.message}`);
  await runWithProfile("demo", async () => {
    const { error } = await client.from("jobs").update({ status: "applied" }).eq("job_id", "demo-gh-4417021");
    assert(!error, `update in demo: ${error?.message}`);
  });
  assert((await countJobs()) === 1, "real database has only its own job");
  const realSeesDemo = await client.from("jobs").select("job_id").eq("job_id", "demo-gh-4417021");
  assert((realSeesDemo.data ?? []).length === 0, "real database never sees demo rows");

  // Re-enabling keeps demo changes; reset puts them back.
  await enableDemo();
  const afterEnable = await runWithProfile("demo", () => client.from("jobs").select("status").eq("job_id", "demo-gh-4417021").single());
  assert(afterEnable.data?.status === "applied", "turning the demo on again keeps demo changes");
  await resetDemo();
  const afterReset = await runWithProfile("demo", () => client.from("jobs").select("status").eq("job_id", "demo-gh-4417021").single());
  assert(afterReset.data?.status === "new", "reset puts the sample data back");
  assert((await countJobs()) === 1, "reset leaves the real database alone");

  releaseDemo();
  await shutdownDbHost(10_000, "demo");
  await shutdownDbHost(10_000, "real");
  console.log("demo smoke test passed");
}

main()
  .then(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    console.error(`Data folder kept for inspection: ${dataDir}`);
    process.exit(1);
  });
