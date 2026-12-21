import { quoteLiteral } from "./rest/buildSql";

/**
 * Reads the local `change_log` (filled by triggers, see bootstrap.ts) for the browser's
 * live updates, which stand in for Supabase Realtime in local mode.
 */

/** Tables with change_log triggers. */
export const CHANGE_TABLES = ["jobs", "automation_runs"] as const;
export type ChangeTable = (typeof CHANGE_TABLES)[number];

/** The only filter the app subscribes with: `<column>=eq.<value>`, on these columns. */
const FILTER_COLUMNS: Record<ChangeTable, string[]> = {
  jobs: [],
  automation_runs: ["workflow_id"],
};

export const MAX_CHANGES_PER_READ = 500;

export interface ChangeRow {
  id: number;
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}

export interface ChangesResult {
  cursor: number;
  changes: ChangeRow[];
  /** More rows are waiting past `cursor`: read again straight away. */
  more: boolean;
}

export type ChangeSqlRunner = (sql: string) => Promise<Record<string, unknown>[]>;

export function isChangeTable(value: string): value is ChangeTable {
  return (CHANGE_TABLES as readonly string[]).includes(value);
}

/** Parses `col=eq.value` for an allowed column; null when absent; throws when unsupported. */
export function parseChangeFilter(
  table: ChangeTable,
  filter: string | null | undefined
): { column: string; value: string } | null {
  if (!filter) return null;
  const match = /^([a-z_][a-z0-9_]*)=eq\.(.*)$/i.exec(filter);
  if (!match || !FILTER_COLUMNS[table].includes(match[1])) {
    throw new Error(`Unsupported live-update filter: ${filter}`);
  }
  return { column: match[1], value: match[2] };
}

/**
 * With no `after`, returns only the current cursor (subscribers start from "now").
 * Otherwise returns rows with id > after, oldest first.
 */
export async function readChanges(
  run: ChangeSqlRunner,
  opts: { table: ChangeTable; after?: number | null; filter?: string | null }
): Promise<ChangesResult> {
  const parsed = parseChangeFilter(opts.table, opts.filter);

  if (opts.after === undefined || opts.after === null || !Number.isFinite(opts.after)) {
    const rows = await run("SELECT coalesce(max(id), 0)::bigint AS cursor FROM public.change_log");
    return { cursor: Number(rows[0]?.cursor ?? 0), changes: [], more: false };
  }

  const after = Math.max(0, Math.floor(opts.after));
  const conditions = [`table_name = ${quoteLiteral(opts.table)}`];
  if (parsed) {
    const col = quoteLiteral(parsed.column);
    const val = quoteLiteral(parsed.value);
    conditions.push(`(new_row ->> ${col} = ${val} OR old_row ->> ${col} = ${val})`);
  }
  // The window covers every table's rows, so the cursor moves on even when nothing matches.
  // One row past the window tells whether more are waiting.
  const sql = `
    WITH scanned AS (
      SELECT id, table_name, op, new_row, old_row FROM public.change_log
      WHERE id > ${after} ORDER BY id LIMIT ${MAX_CHANGES_PER_READ + 1}
    ),
    win AS (SELECT * FROM scanned ORDER BY id LIMIT ${MAX_CHANGES_PER_READ})
    SELECT
      (SELECT count(*) FROM scanned)::int AS scanned,
      (SELECT max(id) FROM win) AS last_id,
      (SELECT coalesce(max(id), 0) FROM public.change_log) AS max_id,
      (SELECT coalesce(json_agg(json_build_object('id', id, 'op', op, 'new_row', new_row, 'old_row', old_row) ORDER BY id), '[]'::json)
         FROM win WHERE ${conditions.join(" AND ")}) AS rows`;
  const [row] = await run(sql);
  const scanned = Number(row?.scanned ?? 0);
  const maxId = Number(row?.max_id ?? 0);
  // A cursor past the end means the log was replaced (restore from a backup): start over
  // from its end rather than waiting for ids to catch up.
  const lastId =
    row?.last_id === null || row?.last_id === undefined ? Math.min(after, maxId) : Number(row.last_id);
  const raw = (typeof row?.rows === "string" ? JSON.parse(row.rows) : row?.rows ?? []) as Array<{
    id: number | string;
    op: string;
    new_row: Record<string, unknown> | null;
    old_row: Record<string, unknown> | null;
  }>;
  return {
    cursor: lastId,
    more: scanned > MAX_CHANGES_PER_READ,
    changes: raw.map((r) => ({
      id: Number(r.id),
      eventType: r.op as ChangeRow["eventType"],
      new: r.new_row,
      old: r.old_row,
    })),
  };
}
