/**
 * Headless smoke test for the local database (no UI).
 *
 *   npx tsx scripts/local-db-smoke.ts
 *
 * Uses a temporary data folder. Checks: the host starts and bootstraps, several processes
 * read and write in parallel through supabase-js, export -> restore round trip, an
 * app-version mismatch replaces the host, and the host exits when idle.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const isChild = process.argv.includes("--child");
const dataDir =
  process.env.SHORTLISTED_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-local-smoke-"));
process.env.SHORTLISTED_DATA_DIR = dataDir;
process.env.SHORTLISTED_DB_MODE = "local";
process.env.SHORTLISTED_DB_HOST_IDLE_MS = process.env.SHORTLISTED_DB_HOST_IDLE_MS || "6000";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAILED: ${message}`);
}

async function childWork(id: string): Promise<void> {
  const { createSupabaseStaticClient } = await import("../src/utils/supabase/server");
  const supabase = createSupabaseStaticClient();
  await Promise.all(
    Array.from({ length: 25 }, async (_, i) => {
      const jobId = `smoke-${id}-${i}`;
      const { error: insertError } = await supabase
        .from("jobs")
        .insert({ job_id: jobId, company: `Company ${id}`, job_title: `Title ${i}` });
      assert(!insertError, `insert ${jobId}: ${insertError?.message}`);
      const { data, error } = await supabase.from("jobs").select("job_id, job_title").eq("job_id", jobId).single();
      assert(!error && data?.job_title === `Title ${i}`, `read back ${jobId}: ${error?.message}`);
    })
  );
}

function runChild(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tsxCli = path.join(__dirname, "..", "node_modules", "tsx", "dist", "cli.mjs");
    const child = spawn(process.execPath, [tsxCli, __filename, "--child", id], {
      env: process.env,
      stdio: "inherit",
    });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`child ${id} exited ${code}`))));
  });
}

async function main(): Promise<void> {
  const client = await import("../src/lib/db/local/hostClient");
  const { readHostInfo, getHostInfoPath } = await import("../src/lib/db/local/paths");
  const { createSupabaseStaticClient } = await import("../src/utils/supabase/server");

  console.log(`Data folder: ${dataDir}`);
  const info = await client.ensureDbHost();
  console.log(`Host ready on ${info.pgPort} (pid ${info.pid})`);

  const supabase = createSupabaseStaticClient();
  const { count, error } = await supabase.from("jobs").select("job_id", { count: "exact", head: true });
  assert(!error && count === 0, `empty jobs table: ${error?.message}`);

  console.log("Parallel writers...");
  await Promise.all(["a", "b", "c"].map(runChild));
  const after = await supabase.from("jobs").select("job_id", { count: "exact", head: true });
  assert(after.count === 75, `75 rows after parallel writers, got ${after.count}`);

  console.log("Export / restore...");
  const exported = await client.callHostControl(readHostInfo()!, "/export", { method: "POST", timeoutMs: 60_000 });
  assert(exported.ok, "export ok");
  const backup = Buffer.from(await exported.arrayBuffer());
  await supabase.from("jobs").delete().like("job_id", "smoke-a-%");
  const deleted = await supabase.from("jobs").select("job_id", { count: "exact", head: true });
  assert(deleted.count === 50, `50 rows after delete, got ${deleted.count}`);
  const restored = await client.callHostControl(readHostInfo()!, "/restore", {
    method: "POST",
    body: new Uint8Array(backup),
    timeoutMs: 120_000,
  });
  assert(restored.ok, `restore ok: ${await restored.text()}`);
  client.resetLocalDbConnection();
  const back = await supabase.from("jobs").select("job_id", { count: "exact", head: true });
  assert(back.count === 75, `75 rows after restore, got ${back.count}`);

  console.log("Version mismatch replaces the host...");
  const before = readHostInfo()!;
  fs.writeFileSync(getHostInfoPath(), JSON.stringify({ ...before, appVersion: "0.0.0-old" }));
  client.resetLocalDbConnection();
  const replaced = await client.ensureDbHost();
  assert(replaced.pid !== before.pid, "a new host process started");
  const still = await supabase.from("jobs").select("job_id", { count: "exact", head: true });
  assert(still.count === 75, "data survives a host restart");

  console.log("Idle exit...");
  client.resetLocalDbConnection();
  const idleInfo = readHostInfo()!;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && fs.existsSync(getHostInfoPath())) {
    await new Promise((r) => setTimeout(r, 500));
  }
  assert(!fs.existsSync(getHostInfoPath()), `host ${idleInfo.pid} exited when idle`);
  const respawned = await client.ensureDbHost();
  assert(respawned.pid !== idleInfo.pid, "host starts again on demand");

  await client.shutdownDbHost();
  console.log("\nLocal database smoke test passed.");
}

function cleanup(): void {
  if (isChild || process.env.KEEP_SMOKE_DATA) return;
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // host may still hold files briefly on Windows
  }
}

(isChild ? childWork(process.argv[process.argv.indexOf("--child") + 1]) : main())
  .then(() => {
    cleanup();
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    cleanup();
    process.exit(1);
  });
