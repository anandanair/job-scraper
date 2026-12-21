import type { SupabaseClient } from "@supabase/supabase-js";
import { MOVE_TABLES, type MoveTable } from "./tables";

/**
 * Copies every app table from one database to another through supabase-js, so the same code
 * works for Supabase → local and local → Supabase. The destination is emptied first; the
 * source is only read.
 */

export class MoveError extends Error {}

export type CopyPhase = "clearing" | "copying" | "verifying";

export interface CopyProgress {
  phase: CopyPhase;
  table: string;
  /** Rows copied so far for this table (copying), else 0. */
  done: number;
  /** Rows in this table at the source. */
  total: number;
}

export interface CopyOptions {
  onProgress?: (progress: CopyProgress) => void;
  /** Set data_moved_to_local_at to null on copied app_settings rows (destination is Supabase). */
  clearMovedMarker?: boolean;
  /**
   * A source column the destination doesn't have (e.g. added by another Shortlisted version or
   * branch) is left out of the copy; this reports each one once.
   */
  onSkippedColumn?: (table: string, column: string) => void;
  /** Overrides for tests. */
  pageSize?: number;
  batchRows?: number;
  batchBytes?: number;
  tables?: readonly MoveTable[];
}

export type TableCounts = Record<string, number>;

const PAGE_SIZE = 500; // under PostgREST's default max-rows (1000)
const BATCH_ROWS = 200;
const BATCH_BYTES = 1024 * 1024;

function describe(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return "unknown error";
  return error.code ? `${error.message} (${error.code})` : String(error.message);
}

/** Row counts per table. */
export async function countRows(
  client: SupabaseClient,
  tables: readonly MoveTable[] = MOVE_TABLES
): Promise<TableCounts> {
  const counts: TableCounts = {};
  for (const { table } of tables) {
    const { count, error } = await client.from(table).select("*", { count: "exact", head: true });
    if (error) throw new MoveError(`Couldn't count ${table}: ${describe(error)}`);
    counts[table] = count ?? 0;
  }
  return counts;
}

async function clearTable(client: SupabaseClient, { table, pk }: MoveTable): Promise<void> {
  const { error } = await client.from(table).delete().not(pk, "is", null);
  if (error) throw new MoveError(`Couldn't empty ${table} in the destination: ${describe(error)}`);
}

/** The column named in a PostgREST "column not found" error (PGRST204), if that's the error. */
export function missingColumnOf(error: { code?: string; message?: string } | null): string | null {
  if (error?.code !== "PGRST204") return null;
  return /Could not find the '([^']+)' column/.exec(error.message ?? "")?.[1] ?? null;
}

function withoutColumns(row: Record<string, unknown>, skipped: Set<string>): Record<string, unknown> {
  if (skipped.size === 0) return row;
  const copy = { ...row };
  for (const column of skipped) delete copy[column];
  return copy;
}

async function insertBatch(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  skipped: Set<string>,
  options: CopyOptions
) {
  if (rows.length === 0) return;
  for (;;) {
    const { error } = await client.from(table).insert(rows.map((row) => withoutColumns(row, skipped)));
    if (!error) return;
    const column = missingColumnOf(error);
    if (!column || skipped.has(column) || skipped.size >= 50) {
      throw new MoveError(`Couldn't copy ${table}: ${describe(error)}`);
    }
    skipped.add(column);
    options.onSkippedColumn?.(table, column);
  }
}

async function copyTable(
  source: SupabaseClient,
  dest: SupabaseClient,
  spec: MoveTable,
  total: number,
  options: CopyOptions
): Promise<void> {
  const pageSize = options.pageSize ?? PAGE_SIZE;
  const batchRows = options.batchRows ?? BATCH_ROWS;
  const batchBytes = options.batchBytes ?? BATCH_BYTES;
  let done = 0;
  const skipped = new Set<string>();
  options.onProgress?.({ phase: "copying", table: spec.table, done, total });

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await source
      .from(spec.table)
      .select("*")
      .order(spec.pk, { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new MoveError(`Couldn't read ${spec.table}: ${describe(error)}`);
    const rows = (data ?? []) as Record<string, unknown>[];
    if (rows.length === 0) break;

    let batch: Record<string, unknown>[] = [];
    let bytes = 0;
    for (const original of rows) {
      const row =
        options.clearMovedMarker && spec.table === "app_settings" && "data_moved_to_local_at" in original
          ? { ...original, data_moved_to_local_at: null }
          : original;
      const size = JSON.stringify(row).length;
      if (batch.length > 0 && (batch.length >= batchRows || bytes + size > batchBytes)) {
        await insertBatch(dest, spec.table, batch, skipped, options);
        done += batch.length;
        options.onProgress?.({ phase: "copying", table: spec.table, done, total });
        batch = [];
        bytes = 0;
      }
      batch.push(row);
      bytes += size;
    }
    await insertBatch(dest, spec.table, batch, skipped, options);
    done += batch.length;
    options.onProgress?.({ phase: "copying", table: spec.table, done, total });

    if (rows.length < pageSize) break;
  }
}

/**
 * Replaces everything in `dest` with the rows in `source`, then checks the counts match.
 * Throws MoveError on any failure; `dest` may then hold part of the data (a retry replaces it).
 */
export async function copyAllData(
  source: SupabaseClient,
  dest: SupabaseClient,
  options: CopyOptions = {}
): Promise<TableCounts> {
  const tables = options.tables ?? MOVE_TABLES;
  const sourceCounts = await countRows(source, tables);

  for (const spec of [...tables].reverse()) {
    options.onProgress?.({ phase: "clearing", table: spec.table, done: 0, total: sourceCounts[spec.table] });
    await clearTable(dest, spec);
  }

  for (const spec of tables) {
    await copyTable(source, dest, spec, sourceCounts[spec.table], options);
  }

  const destCounts: TableCounts = {};
  for (const spec of tables) {
    options.onProgress?.({ phase: "verifying", table: spec.table, done: 0, total: sourceCounts[spec.table] });
    const [count] = Object.values(await countRows(dest, [spec]));
    destCounts[spec.table] = count;
    if (count !== sourceCounts[spec.table]) {
      throw new MoveError(
        `${spec.table} has ${count} rows after copying, but the source has ${sourceCounts[spec.table]}.`
      );
    }
  }
  return destCounts;
}
