import { buildQuery } from "./buildSql";
import { fromPgError, notSingleRow, RestError } from "./errors";
import { parseRestRequest, type RestRequest } from "./parse";
import { loadSchemaCache, type SchemaCache, type SqlRunner } from "./schemaCache";

/**
 * A `fetch` for supabase-js (`createClient(url, key, { global: { fetch } })`) that answers
 * PostgREST requests from a local Postgres instead of the network. App code keeps using
 * the normal supabase-js query builder in both modes.
 */

/** Errors that may mean our schema cache is stale (another process ran a migration). */
const STALE_CACHE_CODES = new Set(["PGRST205", "PGRST204", "PGRST202", "PGRST200", "42703", "42P01", "42883"]);

export interface LocalFetchOptions {
  /** Logs each SQL statement (debugging). */
  debug?: boolean;
}

export type LocalFetch = typeof fetch & { resetSchemaCache(): void };

function jsonResponse(status: number, body: string | null, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : body, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function errorResponse(err: RestError): Response {
  return jsonResponse(err.status, JSON.stringify(err.toJSON()));
}

async function readBody(input: RequestInfo | URL, init?: RequestInit): Promise<string | null> {
  const body = init?.body ?? (input instanceof Request ? await input.clone().text() : null);
  if (body === null || body === undefined) return null;
  if (typeof body === "string") return body;
  return new Response(body as BodyInit).text();
}

function contentRange(req: RestRequest, rows: number, total: number | null): string {
  const totalText = total === null ? "*" : String(total);
  if (req.method !== "GET" && req.method !== "HEAD") return `*/${totalText}`;
  if (rows === 0) return `*/${totalText}`;
  const from = req.offset ?? 0;
  return `${from}-${from + rows - 1}/${totalText}`;
}

export function createLocalFetch(run: SqlRunner, options: LocalFetchOptions = {}): LocalFetch {
  let cache: Promise<SchemaCache> | null = null;

  const getCache = (): Promise<SchemaCache> => {
    if (!cache) {
      cache = loadSchemaCache(run).catch((err) => {
        cache = null;
        throw err;
      });
    }
    return cache;
  };

  const exec = async (req: RestRequest, retried: boolean): Promise<Response> => {
    let built;
    let rows: Record<string, unknown>[];
    try {
      built = buildQuery(await getCache(), req);
      if (options.debug) console.log("[localFetch]", built.sql);
      rows = await run(built.sql);
    } catch (err) {
      const restErr = fromPgError(err);
      if (!retried && STALE_CACHE_CODES.has(restErr.code)) {
        cache = null;
        return exec(req, true);
      }
      throw restErr;
    }

    if (req.rpc && req.target === "exec_migration") cache = null;

    const row = rows[0] ?? {};
    const totalText = row.total;
    const total = totalText === null || totalText === undefined ? null : Number(totalText);
    const bodyText = typeof row.body === "string" ? row.body : row.body == null ? null : JSON.stringify(row.body);

    if (built.kind === "rpc") {
      if (built.rpcReturnsVoid) return jsonResponse(204, null);
      return jsonResponse(200, bodyText ?? "null");
    }

    const isRead = req.method === "GET" || req.method === "HEAD";
    const status = isRead ? 200 : req.method === "POST" ? 201 : req.prefer.returnRepresentation ? 200 : 204;

    if (req.method === "HEAD") {
      return jsonResponse(200, null, { "content-range": contentRange(req, 0, total) });
    }

    if (!isRead && !req.prefer.returnRepresentation) {
      return new Response(null, {
        status: req.method === "POST" ? 201 : 204,
        headers: { "content-range": contentRange(req, 0, total) },
      });
    }

    const data = bodyText ? (JSON.parse(bodyText) as unknown[]) : [];
    const range = contentRange(req, data.length, isRead ? total : data.length);
    if (req.singleObject) {
      if (data.length !== 1) throw notSingleRow(data.length);
      return jsonResponse(status, JSON.stringify(data[0]), { "content-range": range });
    }
    return jsonResponse(status, bodyText ?? "[]", { "content-range": range });
  };

  const localFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const req = parseRestRequest(method, url, headers, await readBody(input, init));
      return await exec(req, false);
    } catch (err) {
      return errorResponse(fromPgError(err));
    }
  }) as LocalFetch;

  localFetch.resetSchemaCache = () => {
    cache = null;
  };
  return localFetch;
}
