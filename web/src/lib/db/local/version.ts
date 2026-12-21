/**
 * The PGlite version bundled with this app (pinned exactly in web/package.json;
 * version.test.ts keeps the two in sync).
 *
 * A data directory is only guaranteed to open with the PGlite version that wrote it.
 * When this changes to a version with a new storage format, db-host must convert the
 * old data (pg_dump with the old version, load into the new one) — see memory/context.md.
 */
export const PGLITE_VERSION = "0.6.3";

/** Compares dotted versions numerically: <0 when a<b, 0 when equal, >0 when a>b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
