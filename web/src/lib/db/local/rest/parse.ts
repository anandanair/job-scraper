import { badRequest, unsupported } from "./errors";

/**
 * Parses the PostgREST requests supabase-js sends into a small request model.
 * Only the features Shortlisted uses are accepted; anything else fails loudly (unsupported()).
 */

export type SelectItem =
  | { kind: "star" }
  | { kind: "column"; name: string; alias?: string; cast?: string }
  | { kind: "embed"; relation: string; alias?: string; items: SelectItem[] };

export type FilterOp =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "like"
  | "ilike"
  | "is"
  | "in"
  | "cs"
  | "cd";

export type Condition =
  | { kind: "filter"; column: string; op: FilterOp; negate: boolean; value: string | string[] }
  | { kind: "and" | "or"; negate: boolean; items: Condition[] };

export interface OrderTerm {
  column: string;
  ascending: boolean;
  nulls?: "first" | "last";
}

export interface RestRequest {
  method: "GET" | "HEAD" | "POST" | "PATCH" | "DELETE";
  /** Table name, or function name when `rpc` is true. */
  target: string;
  rpc: boolean;
  select: SelectItem[];
  /** Top-level conditions, AND-ed. */
  where: Condition[];
  order: OrderTerm[];
  limit?: number;
  offset?: number;
  onConflict?: string[];
  columns?: string[];
  /** URL query args for GET/HEAD rpc calls. */
  rpcQueryArgs: Record<string, string>;
  prefer: {
    returnRepresentation: boolean;
    count: boolean;
    resolution?: "merge" | "ignore";
    missingDefault: boolean;
  };
  singleObject: boolean;
  body: unknown;
}

const OPS = new Set<FilterOp>(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "cs", "cd"]);
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "or", "and", "not.or", "not.and"]);

/** Splits on `sep` at nesting depth 0, ignoring separators inside double quotes. */
export function splitTopLevel(input: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "\\" && quoted && i + 1 < input.length) {
      current += ch + input[i + 1];
      i++;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "(") depth++;
    else if (!quoted && ch === ")") depth--;
    if (ch === sep && depth === 0 && !quoted) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.length > 0 || parts.length > 0) parts.push(current);
  return parts;
}

function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  return value;
}

function unquoteIdentifier(value: string): string {
  return unquote(value.trim());
}

// ---------------------------------------------------------------------------
// select=
// ---------------------------------------------------------------------------

export function parseSelect(raw: string | null): SelectItem[] {
  if (raw === null || raw.trim() === "" || raw.trim() === "*") return [{ kind: "star" }];
  return splitTopLevel(raw).map((part) => parseSelectItem(part.trim()));
}

function parseSelectItem(part: string): SelectItem {
  if (part === "*") return { kind: "star" };
  let alias: string | undefined;
  let rest = part;
  // alias:column — but not the :: of a cast
  const aliasMatch = /^([A-Za-z_][\w]*|"[^"]+"):(?!:)(.+)$/.exec(rest);
  if (aliasMatch) {
    alias = unquoteIdentifier(aliasMatch[1]);
    rest = aliasMatch[2];
  }
  const open = rest.indexOf("(");
  if (open !== -1 && rest.endsWith(")")) {
    let relation = rest.slice(0, open);
    if (relation.includes("!")) {
      const [name, hint] = relation.split("!");
      if (hint !== "inner" && hint !== "left") throw unsupported(`Embedding hint "!${hint}"`);
      if (hint === "inner") throw unsupported("Inner embedding (!inner)");
      relation = name;
    }
    return {
      kind: "embed",
      relation: unquoteIdentifier(relation),
      alias,
      items: parseSelect(rest.slice(open + 1, -1)),
    };
  }
  if (rest.includes("->")) throw unsupported(`JSON path select "${rest}"`);
  const [name, cast] = rest.split("::");
  return { kind: "column", name: unquoteIdentifier(name), alias, cast: cast || undefined };
}

// ---------------------------------------------------------------------------
// filters
// ---------------------------------------------------------------------------

/** Parses `op.value` / `not.op.value` (the right-hand side of `column=...`). */
export function parseOperatorValue(column: string, raw: string): Condition {
  let negate = false;
  let rest = raw;
  if (rest.startsWith("not.")) {
    negate = true;
    rest = rest.slice(4);
  }
  const dot = rest.indexOf(".");
  if (dot === -1) throw badRequest(`"${raw}" is not a valid filter for ${column}`);
  const opRaw = rest.slice(0, dot);
  const valueRaw = rest.slice(dot + 1);
  if (opRaw.includes("(")) throw unsupported(`Filter modifier "${opRaw}"`);
  if (!OPS.has(opRaw as FilterOp)) throw unsupported(`Filter operator "${opRaw}"`);
  const op = opRaw as FilterOp;
  if (op === "in") {
    if (!valueRaw.startsWith("(") || !valueRaw.endsWith(")")) {
      throw badRequest(`"in" filter on ${column} needs a list like (a,b)`);
    }
    const inner = valueRaw.slice(1, -1);
    const values = inner === "" ? [] : splitTopLevel(inner).map((v) => unquote(v));
    return { kind: "filter", column, op, negate, value: values };
  }
  return { kind: "filter", column, op, negate, value: unquote(valueRaw) };
}

/** Parses the inside of `or=(...)` / `and(...)`. */
export function parseLogicItems(inner: string): Condition[] {
  return splitTopLevel(inner).map((raw) => parseLogicItem(raw.trim()));
}

function parseLogicItem(raw: string): Condition {
  let negate = false;
  let rest = raw;
  if (rest.startsWith("not.and(") || rest.startsWith("not.or(")) {
    negate = true;
    rest = rest.slice(4);
  }
  for (const kind of ["and", "or"] as const) {
    if (rest.startsWith(`${kind}(`) && rest.endsWith(")")) {
      return { kind, negate, items: parseLogicItems(rest.slice(kind.length + 1, -1)) };
    }
  }
  const dot = rest.indexOf(".");
  if (dot === -1) throw badRequest(`"${raw}" is not a valid filter`);
  return parseOperatorValue(unquoteIdentifier(rest.slice(0, dot)), rest.slice(dot + 1));
}

export function parseLogicParam(key: string, value: string): Condition {
  const negate = key.startsWith("not.");
  const kind = (negate ? key.slice(4) : key) as "and" | "or";
  if (!value.startsWith("(") || !value.endsWith(")")) throw badRequest(`"${key}" needs a list in parentheses`);
  return { kind, negate, items: parseLogicItems(value.slice(1, -1)) };
}

// ---------------------------------------------------------------------------
// order=
// ---------------------------------------------------------------------------

export function parseOrder(raw: string | null): OrderTerm[] {
  if (!raw) return [];
  return splitTopLevel(raw).map((term) => {
    const parts = term.split(".");
    const column = unquoteIdentifier(parts[0]);
    const order: OrderTerm = { column, ascending: true };
    for (const p of parts.slice(1)) {
      if (p === "asc") order.ascending = true;
      else if (p === "desc") order.ascending = false;
      else if (p === "nullsfirst") order.nulls = "first";
      else if (p === "nullslast") order.nulls = "last";
      else throw badRequest(`"${term}" is not a valid order`);
    }
    return order;
  });
}

function parseColumnList(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  return splitTopLevel(raw).map((c) => unquoteIdentifier(c));
}

function parseNonNegativeInt(raw: string | null, name: string): number | undefined {
  if (raw === null) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw badRequest(`"${name}" must be a whole number`);
  return n;
}

function parsePrefer(headers: Headers): RestRequest["prefer"] {
  const tokens = (headers.get("prefer") || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const prefer: RestRequest["prefer"] = { returnRepresentation: false, count: false, missingDefault: false };
  for (const t of tokens) {
    if (t === "return=representation") prefer.returnRepresentation = true;
    else if (t === "count=exact" || t === "count=planned" || t === "count=estimated") prefer.count = true;
    else if (t === "resolution=merge-duplicates") prefer.resolution = "merge";
    else if (t === "resolution=ignore-duplicates") prefer.resolution = "ignore";
    else if (t === "missing=default") prefer.missingDefault = true;
  }
  return prefer;
}

/** Parses a supabase-js request. `pathname` is the URL path after /rest/v1/. */
export function parseRestRequest(
  method: string,
  url: URL,
  headers: Headers,
  bodyText: string | null
): RestRequest {
  const upper = method.toUpperCase();
  if (!["GET", "HEAD", "POST", "PATCH", "DELETE"].includes(upper)) throw unsupported(`HTTP method ${method}`);
  const path = url.pathname.replace(/^.*\/rest\/v1\//, "");
  const rpc = path.startsWith("rpc/");
  const target = decodeURIComponent(rpc ? path.slice(4) : path);
  if (!target || target.includes("/")) throw badRequest(`Unknown path "${url.pathname}"`);

  const accept = headers.get("accept") || "";
  if (accept.includes("text/csv")) throw unsupported("CSV responses");
  if (accept.includes("vnd.pgrst.plan")) throw unsupported("explain()");

  const params = url.searchParams;
  const where: Condition[] = [];
  const rpcQueryArgs: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    if (RESERVED.has(key)) {
      if (key === "or" || key === "and" || key === "not.or" || key === "not.and") {
        where.push(parseLogicParam(key, value));
      }
      continue;
    }
    if (key.includes(".")) throw unsupported(`Embedded resource parameter "${key}"`);
    if (rpc && (upper === "GET" || upper === "HEAD")) {
      rpcQueryArgs[key] = value;
      continue;
    }
    where.push(parseOperatorValue(key, value));
  }

  let body: unknown = null;
  if (bodyText && bodyText.length > 0) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      throw badRequest("The request body is not valid JSON");
    }
  }

  const onConflict = parseColumnList(params.get("on_conflict"));
  return {
    method: upper as RestRequest["method"],
    target,
    rpc,
    select: parseSelect(params.get("select")),
    where,
    order: parseOrder(params.get("order")),
    limit: parseNonNegativeInt(params.get("limit"), "limit"),
    offset: parseNonNegativeInt(params.get("offset"), "offset"),
    onConflict,
    columns: parseColumnList(params.get("columns")),
    rpcQueryArgs,
    prefer: parsePrefer(headers),
    singleObject: accept.includes("application/vnd.pgrst.object+json"),
    body,
  };
}
