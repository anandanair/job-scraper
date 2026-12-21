/**
 * What the translator needs to know about the `public` schema: columns and their types
 * (to cast literals), keys and foreign keys (to embed related rows the way PostgREST does),
 * and function signatures (for rpc()).
 */

export type SqlRunner = (sql: string) => Promise<Record<string, unknown>[]>;

export interface TableInfo {
  name: string;
  /** column name -> SQL type (format_type output, e.g. "text[]", "timestamp with time zone"). */
  columns: Map<string, string>;
  primaryKey: string[];
  /** Column sets that are unique (primary key and unique constraints). */
  uniqueKeys: string[][];
}

export interface ForeignKey {
  table: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
}

export interface FunctionInfo {
  name: string;
  args: { name: string; type: string }[];
  returnsSet: boolean;
  returnType: string;
}

export type Relationship =
  | { kind: "many-to-one" | "one-to-one" | "one-to-many"; target: string; localColumns: string[]; targetColumns: string[] };

export interface SchemaCache {
  tables: Map<string, TableInfo>;
  foreignKeys: ForeignKey[];
  functions: Map<string, FunctionInfo[]>;
}

const COLUMNS_SQL = `
SELECT c.relname AS table_name, a.attname AS column_name, format_type(a.atttypid, a.atttypmod) AS column_type
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, a.attnum`;

const CONSTRAINTS_SQL = `
SELECT con.contype AS kind, cl.relname AS table_name,
       to_json(ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(n, o)
             JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n ORDER BY k.o)) AS columns,
       fcl.relname AS ref_table,
       to_json(ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(n, o)
             JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.n ORDER BY k.o)) AS ref_columns
FROM pg_constraint con
JOIN pg_class cl ON cl.oid = con.conrelid
JOIN pg_namespace n ON n.oid = cl.relnamespace
LEFT JOIN pg_class fcl ON fcl.oid = con.confrelid
WHERE n.nspname = 'public' AND con.contype IN ('p', 'u', 'f')`;

const FUNCTIONS_SQL = `
SELECT p.proname AS name, p.proretset AS returns_set, format_type(p.prorettype, NULL) AS return_type,
       p.pronargs AS nargs,
       to_json(coalesce(p.proargnames, ARRAY[]::text[])) AS arg_names,
       to_json(coalesce(p.proargmodes::text[], ARRAY[]::text[])) AS arg_modes,
       to_json(ARRAY(SELECT format_type(t, NULL) FROM unnest(p.proargtypes) t)) AS arg_types
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f'`;

function asArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function loadSchemaCache(run: SqlRunner): Promise<SchemaCache> {
  const [columnRows, constraintRows, functionRows] = [
    await run(COLUMNS_SQL),
    await run(CONSTRAINTS_SQL),
    await run(FUNCTIONS_SQL),
  ];

  const tables = new Map<string, TableInfo>();
  for (const row of columnRows) {
    const name = String(row.table_name);
    let table = tables.get(name);
    if (!table) {
      table = { name, columns: new Map(), primaryKey: [], uniqueKeys: [] };
      tables.set(name, table);
    }
    table.columns.set(String(row.column_name), String(row.column_type));
  }

  const foreignKeys: ForeignKey[] = [];
  for (const row of constraintRows) {
    const table = tables.get(String(row.table_name));
    const columns = asArray(row.columns);
    if (!table) continue;
    if (row.kind === "p") {
      table.primaryKey = columns;
      table.uniqueKeys.push(columns);
    } else if (row.kind === "u") {
      table.uniqueKeys.push(columns);
    } else if (row.kind === "f" && row.ref_table) {
      foreignKeys.push({
        table: table.name,
        columns,
        refTable: String(row.ref_table),
        refColumns: asArray(row.ref_columns),
      });
    }
  }

  const functions = new Map<string, FunctionInfo[]>();
  for (const row of functionRows) {
    const names = asArray(row.arg_names);
    const modes = asArray(row.arg_modes);
    const types = asArray(row.arg_types);
    // proargtypes lists input arguments only; proargnames/proargmodes list all (incl. TABLE columns).
    const inputNames = modes.length ? names.filter((_, i) => ["i", "b", "v"].includes(modes[i])) : names;
    const args = types.map((type, i) => ({ name: inputNames[i] ?? `$${i + 1}`, type }));
    const info: FunctionInfo = {
      name: String(row.name),
      args,
      returnsSet: row.returns_set === true || row.returns_set === "t",
      returnType: String(row.return_type),
    };
    const list = functions.get(info.name) ?? [];
    list.push(info);
    functions.set(info.name, list);
  }

  return { tables, foreignKeys, functions };
}

function sameColumns(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((c) => b.includes(c));
}

/** How `target` relates to `table`, following PostgREST's rules for embedding. */
export function findRelationship(cache: SchemaCache, table: string, target: string): Relationship | null {
  // table.fk -> target: each row points at one target row.
  const outgoing = cache.foreignKeys.find((fk) => fk.table === table && fk.refTable === target);
  if (outgoing) {
    return {
      kind: "many-to-one",
      target,
      localColumns: outgoing.columns,
      targetColumns: outgoing.refColumns,
    };
  }
  // target.fk -> table: many target rows per row, or one when the FK columns are unique.
  const incoming = cache.foreignKeys.find((fk) => fk.table === target && fk.refTable === table);
  if (incoming) {
    const targetInfo = cache.tables.get(target);
    const unique = Boolean(targetInfo?.uniqueKeys.some((key) => sameColumns(key, incoming.columns)));
    return {
      kind: unique ? "one-to-one" : "one-to-many",
      target,
      localColumns: incoming.refColumns,
      targetColumns: incoming.columns,
    };
  }
  return null;
}

/** Picks the overload of `name` whose input arguments match the given argument names. */
export function findFunction(cache: SchemaCache, name: string, argNames: string[]): FunctionInfo | null {
  const candidates = cache.functions.get(name) ?? [];
  const given = new Set(argNames);
  return (
    candidates.find(
      (fn) => fn.args.length === given.size && fn.args.every((a) => given.has(a.name))
    ) ??
    candidates.find((fn) => argNames.every((n) => fn.args.some((a) => a.name === n))) ??
    null
  );
}
