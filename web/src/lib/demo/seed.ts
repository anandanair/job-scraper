import type { SupabaseClient } from "@supabase/supabase-js";
import { missingColumnOf } from "@/lib/db/move/copy";
import { MOVE_TABLES } from "@/lib/db/move/tables";
import { buildDemoFixture, DEMO_SEED_TABLES, type DemoFixture } from "./fixture";

const BATCH_ROWS = 40;

export class DemoSeedError extends Error {}

function pkOf(table: string): string {
  const found = MOVE_TABLES.find((t) => t.table === table);
  if (!found) throw new DemoSeedError(`No primary key known for ${table}`);
  return found.pk;
}

function describe(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return "unknown error";
  return error.code ? `${error.message} (${error.code})` : String(error.message);
}

async function clearTable(client: SupabaseClient, table: string): Promise<void> {
  const pk = pkOf(table);
  const { error } = await client.from(table).delete().not(pk, "is", null);
  if (error) throw new DemoSeedError(`Couldn't empty ${table}: ${describe(error)}`);
}

/**
 * Inserts rows in batches. A fixture column the database no longer has (a later migration
 * dropped it) is left out instead of failing the whole seed.
 */
async function insertRows(client: SupabaseClient, table: string, rows: Record<string, unknown>[]): Promise<void> {
  const skipped = new Set<string>();
  for (let i = 0; i < rows.length; i += BATCH_ROWS) {
    for (;;) {
      const batch = rows.slice(i, i + BATCH_ROWS).map((row) => {
        if (skipped.size === 0) return row;
        const copy = { ...row };
        for (const column of skipped) delete copy[column];
        return copy;
      });
      const { error } = await client.from(table).insert(batch);
      if (!error) break;
      const missing = missingColumnOf(error);
      if (missing && !skipped.has(missing)) {
        skipped.add(missing);
        continue;
      }
      throw new DemoSeedError(`Couldn't add demo rows to ${table}: ${describe(error)}`);
    }
  }
}

/**
 * Replaces everything in the demo database with the demo fixture. Only ever called with the
 * demo workspace's client (see service.ts). Reference data (linkedin_geo_locations) is kept.
 */
export async function seedDemoDatabase(client: SupabaseClient, fixture: DemoFixture = buildDemoFixture()): Promise<void> {
  for (const table of [...DEMO_SEED_TABLES].reverse()) await clearTable(client, table);
  for (const table of DEMO_SEED_TABLES) await insertRows(client, table, fixture[table]);
}
