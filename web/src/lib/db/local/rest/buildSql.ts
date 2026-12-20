import { badRequest, unknownColumn, unknownFunction, unknownPayloadColumn, unknownRelationship, unknownTable, unsupported } from "./errors";
import type { Condition, RestRequest, SelectItem } from "./parse";
import { findFunction, findRelationship, type SchemaCache, type TableInfo } from "./schemaCache";

/**
 * Turns a parsed supabase-js request into ONE SQL statement whose single row has
 * `total` (text, for counts) and `body` (JSON text). JSON is built inside Postgres
 * (json_agg / row_to_json), exactly as PostgREST does, so values serialize identically.
 *
 * Every value is an escaped literal: the local host multiplexes clients onto one
 * Postgres session per protocol message, so queries cannot use bind parameters.
 */

export interface BuiltQuery {
  sql: string;
  /** "void" rpc responses have no body. */
  kind: "rows" | "rpc";
  rpcReturnsVoid?: boolean;
}

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Same escaping as node-postgres' escapeLiteral (works with standard_conforming_strings on or off). */
export function quoteLiteral(value: string): string {
  let hasBackslash = false;
  let out = "'";
  for (const ch of value) {
    if (ch === "'") out += "''";
    else if (ch === "\\") {
      out += "\\\\";
      hasBackslash = true;
    } else out += ch;
  }
  out += "'";
  return hasBackslash ? ` E${out}` : out;
}

const SAFE_TYPE = /^[a-z_][a-z0-9_ ]*(\([0-9, ]+\))?(\[\])*$/i;

function castTo(type: string): string {
  if (!SAFE_TYPE.test(type)) throw badRequest(`"${type}" is not a valid type`);
  return type;
}

function table(cache: SchemaCache, name: string): TableInfo {
  const info = cache.tables.get(name);
  if (!info) throw unknownTable(name);
  return info;
}

function columnType(t: TableInfo, column: string): string {
  const type = t.columns.get(column);
  if (!type) throw unknownColumn(t.name, column);
  return type;
}

function valueLiteral(value: unknown, type: string): string {
  if (value === null || value === undefined) return `NULL::${castTo(type)}`;
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return `${quoteLiteral(text)}::${castTo(type)}`;
}

// ---------------------------------------------------------------------------
// WHERE
// ---------------------------------------------------------------------------

function conditionSql(t: TableInfo, alias: string, c: Condition): string {
  if (c.kind !== "filter") {
    if (c.items.length === 0) return c.negate ? "false" : "true";
    const joined = c.items.map((i) => conditionSql(t, alias, i)).join(c.kind === "and" ? " AND " : " OR ");
    return c.negate ? `NOT (${joined})` : `(${joined})`;
  }
  const type = columnType(t, c.column);
  const ref = `${alias}.${quoteIdent(c.column)}`;
  const v = c.value;
  let expr: string;
  switch (c.op) {
    case "eq":
    case "neq":
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const sym = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" }[c.op];
      expr = `${ref} ${sym} ${valueLiteral(v, type)}`;
      break;
    }
    case "like":
    case "ilike":
      expr = `${ref}::text ${c.op === "like" ? "LIKE" : "ILIKE"} ${quoteLiteral(String(v).replace(/\*/g, "%"))}`;
      break;
    case "is": {
      const word = String(v).toLowerCase();
      if (!["null", "true", "false", "unknown"].includes(word)) {
        throw badRequest(`"is" filter on ${c.column} accepts null, true, false or unknown`);
      }
      expr = `${ref} IS ${word.toUpperCase()}`;
      break;
    }
    case "in": {
      const values = Array.isArray(v) ? v : [String(v)];
      expr = values.length === 0 ? "false" : `${ref} IN (${values.map((x) => valueLiteral(x, type)).join(", ")})`;
      break;
    }
    case "cs":
    case "cd":
      expr = `${ref} ${c.op === "cs" ? "@>" : "<@"} ${valueLiteral(v, type)}`;
      break;
    default:
      throw unsupported(`Filter operator "${(c as { op: string }).op}"`);
  }
  return c.negate ? `NOT (${expr})` : expr;
}

function whereSql(t: TableInfo, alias: string, conditions: Condition[]): string {
  if (conditions.length === 0) return "";
  return ` WHERE ${conditions.map((c) => conditionSql(t, alias, c)).join(" AND ")}`;
}

// ---------------------------------------------------------------------------
// SELECT list (with embedded related rows)
// ---------------------------------------------------------------------------

function selectListSql(cache: SchemaCache, t: TableInfo, alias: string, items: SelectItem[], depth: number): string {
  if (depth > 3) throw unsupported("Embedding deeper than 3 levels");
  const parts = items.map((item) => {
    if (item.kind === "star") return `${alias}.*`;
    if (item.kind === "column") {
      columnType(t, item.name);
      const ref = `${alias}.${quoteIdent(item.name)}`;
      const expr = item.cast ? `${ref}::${castTo(item.cast)}` : ref;
      return `${expr} AS ${quoteIdent(item.alias ?? item.name)}`;
    }
    const rel = findRelationship(cache, t.name, item.relation);
    if (!rel) throw unknownRelationship(t.name, item.relation);
    const target = table(cache, rel.target);
    const e = `_e${depth}`;
    const j = `_j${depth}`;
    const inner = selectListSql(cache, target, e, item.items, depth + 1);
    const on = rel.localColumns
      .map((lc, i) => `${e}.${quoteIdent(rel.targetColumns[i])} = ${alias}.${quoteIdent(lc)}`)
      .join(" AND ");
    const from = `FROM public.${quoteIdent(target.name)} ${e} WHERE ${on}`;
    const name = quoteIdent(item.alias ?? item.relation);
    if (rel.kind === "one-to-many") {
      return `coalesce((SELECT json_agg(${j}) FROM (SELECT ${inner} ${from}) ${j}), '[]'::json) AS ${name}`;
    }
    return `(SELECT row_to_json(${j}) FROM (SELECT ${inner} ${from} LIMIT 1) ${j}) AS ${name}`;
  });
  return parts.join(", ");
}

function orderSql(t: TableInfo, alias: string, req: RestRequest): string {
  if (req.order.length === 0) return "";
  const terms = req.order.map((o) => {
    columnType(t, o.column);
    const nulls = o.nulls ? ` NULLS ${o.nulls.toUpperCase()}` : "";
    return `${alias}.${quoteIdent(o.column)} ${o.ascending ? "ASC" : "DESC"}${nulls}`;
  });
  return ` ORDER BY ${terms.join(", ")}`;
}

function pageSql(req: RestRequest): string {
  let sql = "";
  if (req.limit !== undefined) sql += ` LIMIT ${req.limit}`;
  if (req.offset !== undefined) sql += ` OFFSET ${req.offset}`;
  return sql;
}

function bodySql(cache: SchemaCache, t: TableInfo, source: string, req: RestRequest, withPaging: boolean): string {
  const list = selectListSql(cache, t, "t", req.select, 0);
  const tail = withPaging ? `${orderSql(t, "t", req)}${pageSql(req)}` : "";
  return `(SELECT coalesce(json_agg(_r), '[]'::json)::text FROM (SELECT ${list} FROM ${source} t${tail}) _r)`;
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

function buildSelect(cache: SchemaCache, req: RestRequest): BuiltQuery {
  const t = table(cache, req.target);
  const head = req.method === "HEAD";
  const base = `SELECT t.* FROM public.${quoteIdent(t.name)} t${whereSql(t, "t", req.where)}`;
  const total = req.prefer.count ? "(SELECT count(*) FROM _base)::text" : "NULL::text";
  const body = head ? "NULL::text" : bodySql(cache, t, "_base", req, true);
  return { kind: "rows", sql: `WITH _base AS (${base}) SELECT ${total} AS total, ${body} AS body` };
}

function payloadRows(req: RestRequest): Record<string, unknown>[] {
  const body = req.body;
  if (Array.isArray(body)) {
    if (!body.every((r) => r && typeof r === "object" && !Array.isArray(r))) {
      throw badRequest("Every row to insert must be an object");
    }
    return body as Record<string, unknown>[];
  }
  if (body && typeof body === "object") return [body as Record<string, unknown>];
  throw badRequest("The request body must be a JSON object or array");
}

function payloadColumns(t: TableInfo, req: RestRequest, rows: Record<string, unknown>[]): string[] {
  const cols = req.columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  for (const c of cols) if (!t.columns.has(c)) throw unknownPayloadColumn(t.name, c);
  return cols;
}

function mutationResult(cache: SchemaCache, t: TableInfo, mutation: string, req: RestRequest): BuiltQuery {
  const body = req.prefer.returnRepresentation ? bodySql(cache, t, "_m", req, false) : "NULL::text";
  return {
    kind: "rows",
    sql: `WITH _m AS (${mutation} RETURNING t.*) SELECT (SELECT count(*) FROM _m)::text AS total, ${body} AS body`,
  };
}

function buildInsert(cache: SchemaCache, req: RestRequest): BuiltQuery {
  const t = table(cache, req.target);
  const rows = payloadRows(req);
  const cols = payloadColumns(t, req, rows);
  const target = `public.${quoteIdent(t.name)}`;
  let mutation: string;
  if (cols.length === 0) {
    if (rows.length !== 1) throw unsupported("Inserting several empty rows");
    mutation = `INSERT INTO ${target} AS t DEFAULT VALUES`;
  } else {
    const list = cols.map(quoteIdent).join(", ");
    const json = quoteLiteral(JSON.stringify(rows));
    mutation = `INSERT INTO ${target} AS t (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${target}, ${json}::json)`;
  }
  if (req.prefer.resolution) {
    const conflict = req.onConflict ?? t.primaryKey;
    if (conflict.length === 0) throw badRequest(`Upsert on ${t.name} needs on_conflict columns`);
    for (const c of conflict) columnType(t, c);
    const updates = cols.filter((c) => !conflict.includes(c));
    const action =
      req.prefer.resolution === "ignore" || updates.length === 0
        ? "DO NOTHING"
        : `DO UPDATE SET ${updates.map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`).join(", ")}`;
    mutation += ` ON CONFLICT (${conflict.map(quoteIdent).join(", ")}) ${action}`;
  }
  return mutationResult(cache, t, mutation, req);
}

function buildUpdate(cache: SchemaCache, req: RestRequest): BuiltQuery {
  const t = table(cache, req.target);
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw badRequest("An update needs a JSON object body");
  }
  const cols = payloadColumns(t, { ...req, columns: undefined }, [req.body as Record<string, unknown>]);
  if (cols.length === 0) throw badRequest("An update needs at least one column");
  const target = `public.${quoteIdent(t.name)}`;
  const json = quoteLiteral(JSON.stringify(req.body));
  const sets = cols.map((c) => `${quoteIdent(c)} = _v.${quoteIdent(c)}`).join(", ");
  const mutation = `UPDATE ${target} AS t SET ${sets} FROM json_populate_record(NULL::${target}, ${json}::json) AS _v${whereSql(t, "t", req.where)}`;
  return mutationResult(cache, t, mutation, req);
}

function buildDelete(cache: SchemaCache, req: RestRequest): BuiltQuery {
  const t = table(cache, req.target);
  const mutation = `DELETE FROM public.${quoteIdent(t.name)} AS t${whereSql(t, "t", req.where)}`;
  return mutationResult(cache, t, mutation, req);
}

function buildRpc(cache: SchemaCache, req: RestRequest): BuiltQuery {
  if (req.where.length > 0 || req.order.length > 0) throw unsupported("Filtering rpc() results");
  let args: Record<string, unknown>;
  if (req.method === "GET" || req.method === "HEAD") args = req.rpcQueryArgs;
  else if (req.body === null) args = {};
  else if (typeof req.body === "object" && !Array.isArray(req.body)) args = req.body as Record<string, unknown>;
  else throw badRequest("rpc() arguments must be a JSON object");

  const argNames = Object.keys(args).filter((k) => args[k] !== undefined);
  const fn = findFunction(cache, req.target, argNames);
  if (!fn) throw unknownFunction(req.target);
  const argSql = fn.args
    .filter((a) => argNames.includes(a.name))
    .map((a) => `${quoteIdent(a.name)} := ${valueLiteral(args[a.name], a.type)}`)
    .join(", ");
  const call = `public.${quoteIdent(fn.name)}(${argSql})`;

  if (fn.returnType === "void") {
    return { kind: "rpc", rpcReturnsVoid: true, sql: `SELECT ${call}, NULL::text AS total, NULL::text AS body` };
  }
  if (fn.returnsSet) {
    return {
      kind: "rpc",
      sql: `SELECT NULL::text AS total, coalesce(json_agg(_r), '[]'::json)::text AS body FROM ${call} _r`,
    };
  }
  return { kind: "rpc", sql: `SELECT NULL::text AS total, to_json(${call})::text AS body` };
}

export function buildQuery(cache: SchemaCache, req: RestRequest): BuiltQuery {
  if (req.rpc) return buildRpc(cache, req);
  switch (req.method) {
    case "GET":
    case "HEAD":
      return buildSelect(cache, req);
    case "POST":
      return buildInsert(cache, req);
    case "PATCH":
      return buildUpdate(cache, req);
    case "DELETE":
      return buildDelete(cache, req);
  }
}
