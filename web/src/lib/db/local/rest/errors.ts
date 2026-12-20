/**
 * PostgREST-shaped errors. supabase-js surfaces these as `{ error: { code, message, details, hint } }`,
 * and app code checks some codes (PGRST116, PGRST205, 42P01, 42703), so local mode must match.
 */
export class RestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: string | null = null,
    public readonly hint: string | null = null
  ) {
    super(message);
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details, hint: this.hint };
  }
}

export const unknownTable = (table: string) =>
  new RestError(
    404,
    "PGRST205",
    `Could not find the table 'public.${table}' in the schema cache`
  );

export const unknownColumn = (table: string, column: string) =>
  new RestError(400, "42703", `column ${table}.${column} does not exist`);

export const unknownPayloadColumn = (table: string, column: string) =>
  new RestError(400, "PGRST204", `Could not find the '${column}' column of '${table}' in the schema cache`);

export const unknownFunction = (fn: string) =>
  new RestError(404, "PGRST202", `Could not find the function public.${fn} in the schema cache`);

export const unknownRelationship = (table: string, target: string) =>
  new RestError(
    400,
    "PGRST200",
    `Could not find a relationship between '${table}' and '${target}' in the schema cache`
  );

export const badRequest = (message: string, details: string | null = null) =>
  new RestError(400, "PGRST100", message, details);

/** A feature supabase-js can send that the local translator does not implement yet. */
export const unsupported = (what: string) =>
  new RestError(
    400,
    "PGRST100",
    `${what} is not supported in local mode`,
    null,
    "Add support in web/src/lib/db/local/rest/ with a contract test."
  );

export const notSingleRow = (rows: number) =>
  new RestError(
    406,
    "PGRST116",
    "JSON object requested, multiple (or no) rows returned",
    `The result contains ${rows} rows`
  );

/** HTTP status PostgREST uses for a Postgres SQLSTATE. */
export function statusForSqlState(code: string | undefined): number {
  if (!code) return 500;
  if (code === "23505" || code === "23503") return 409;
  if (code === "42P01" || code === "42883") return 404;
  if (code === "42501") return 403;
  if (code === "25006") return 405;
  if (code === "53400" || code === "57014") return 503;
  const cls = code.slice(0, 2);
  if (["08", "09", "0L", "0P", "22", "23", "28", "2D", "2F", "39", "3B", "40", "42", "P0", "XX"].includes(cls)) {
    return cls === "XX" || cls === "08" ? 503 : 400;
  }
  return 500;
}

export interface PgLikeError {
  code?: string;
  message?: string;
  detail?: string;
  hint?: string;
}

export function fromPgError(err: unknown): RestError {
  if (err instanceof RestError) return err;
  const e = (err ?? {}) as PgLikeError;
  return new RestError(
    statusForSqlState(e.code),
    e.code || "PGRST000",
    e.message || String(err),
    e.detail ?? null,
    e.hint ?? null
  );
}
