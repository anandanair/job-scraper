import { getLocalSupabaseClient, resetLocalSchemaCache } from "@/lib/db/local/client";
import { ensureDbHost, startKeepalive, stopKeepalive } from "@/lib/db/local/hostClient";
import { seedDemoDatabase } from "./seed";

/**
 * The demo workspace: a separate local database (lib/db/local, profile "demo") filled with
 * the sample data in fixture/. Starting, filling and resetting it are serialised so two tabs
 * can't seed at the same time.
 */

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

function demoClient() {
  return getLocalSupabaseClient("demo");
}

async function isSeeded(): Promise<boolean> {
  const { count, error } = await demoClient().from("app_settings").select("id", { count: "exact", head: true });
  if (error) throw new Error(`Couldn't read the demo data: ${error.message}`);
  const { count: jobs } = await demoClient().from("jobs").select("job_id", { count: "exact", head: true });
  return (count ?? 0) > 0 && (jobs ?? 0) > 0;
}

/**
 * Company intel in the demo is sample data; keep it "fresh" so opening it never starts a
 * live web lookup for a company that doesn't exist.
 */
async function freshenCompanyIntel(): Promise<void> {
  const now = new Date().toISOString();
  await demoClient()
    .from("company_profiles")
    .update({ updated_at: now, pulse_updated_at: now, deep_updated_at: now })
    .not("company_name", "is", null);
}

async function start(): Promise<void> {
  await ensureDbHost("demo");
  startKeepalive(60_000, "demo");
}

/** Starts the demo database and fills it the first time. */
export function enableDemo(): Promise<void> {
  return serialized(async () => {
    await start();
    if (!(await isSeeded())) await seedDemoDatabase(demoClient());
    else await freshenCompanyIntel();
  });
}

/** Puts the sample data back the way it started. */
export function resetDemo(): Promise<void> {
  return serialized(async () => {
    await start();
    resetLocalSchemaCache("demo");
    await seedDemoDatabase(demoClient());
  });
}

/** Lets the demo database idle out once this server stops using it. */
export function releaseDemo(): void {
  stopKeepalive("demo");
}
