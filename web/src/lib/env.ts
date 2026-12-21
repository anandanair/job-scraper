import fs from "fs";
import path from "path";
import { currentDir, getDataDir, isPackagedRuntime } from "@/lib/paths";
import { appEnv } from "@/lib/env-compat";

/**
 * Minimal, dependency-free .env reader/writer shared by the server, proxy and setup routes.
 *
 * Parsing rules (subset of dotenv): `KEY=value`, optional `export ` prefix, `#` comments,
 * single/double-quoted values (double quotes support \n, \r, \t, \", \\ escapes), and
 * values containing `=`. Unquoted values have trailing ` # comment` stripped.
 */

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function unescapeDoubleQuoted(value: string): string {
  return value.replace(/\\([nrt"\\])/g, (_, ch: string) =>
    ch === "n" ? "\n" : ch === "r" ? "\r" : ch === "t" ? "\t" : ch
  );
}

export function parseEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!KEY_RE.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = unescapeDoubleQuoted(value.slice(1, -1));
    } else if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    } else {
      const hash = value.search(/\s#/);
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

/** Serializes a value as a double-quoted .env value that parseEnv (and dotenv) read back exactly. */
export function serializeEnvValue(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r");
  return `"${escaped}"`;
}

/**
 * Returns `content` with `updates` applied: existing keys are replaced in place, new keys are
 * appended, keys mapped to `null` are removed, and all other lines (comments, user variables)
 * are kept as-is.
 */
export function mergeEnvContent(content: string, updates: Record<string, string | null>): string {
  const remaining = new Map(Object.entries(updates));
  const lines = content ? content.split(/\r?\n/) : [];
  const result: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim().replace(/^export\s+/, "");
    const eq = trimmed.indexOf("=");
    const key = eq > 0 ? trimmed.slice(0, eq).trim() : "";
    if (key && remaining.has(key)) {
      const value = remaining.get(key);
      remaining.delete(key);
      if (value !== null && value !== undefined) result.push(`${key}=${serializeEnvValue(value)}`);
      continue;
    }
    result.push(line);
  }

  while (result.length > 0 && result[result.length - 1].trim() === "") result.pop();
  for (const [key, value] of remaining) {
    if (value !== null && value !== undefined) result.push(`${key}=${serializeEnvValue(value)}`);
  }
  return result.join("\n") + "\n";
}

/** Writes a file atomically (temp file + rename) so a crash never leaves a truncated .env. */
export function writeFileAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

/** Resolves the web/.env.local and repo-root .env paths (or App Data env paths when packaged). */
export function getEnvFilePaths(cwd: string = currentDir()): { webEnvPath: string; rootEnvPath: string } {
  if (appEnv("DATA_DIR")?.trim() || isPackagedRuntime(cwd)) {
    const dataDir = getDataDir(cwd);
    return {
      webEnvPath: path.resolve(dataDir, ".env.local"),
      rootEnvPath: path.resolve(dataDir, ".env"),
    };
  }

  const isWebCwd =
    fs.existsSync(/*turbopackIgnore: true*/ path.resolve(cwd, "next.config.ts")) || fs.existsSync(/*turbopackIgnore: true*/ path.resolve(cwd, "next.config.js"));
  return {
    webEnvPath: isWebCwd ? path.resolve(cwd, ".env.local") : path.resolve(cwd, "web", ".env.local"),
    rootEnvPath: isWebCwd ? path.resolve(cwd, "..", ".env") : path.resolve(cwd, ".env"),
  };
}

/** Reads and merges web/.env.local (wins) and root .env. Missing or unreadable files are ignored. */
export function readEnvFiles(cwd: string = currentDir()): Record<string, string> {
  const { webEnvPath, rootEnvPath } = getEnvFilePaths(cwd);
  const merged: Record<string, string> = {};
  for (const p of [rootEnvPath, webEnvPath]) {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ p)) Object.assign(merged, parseEnv(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf-8")));
    } catch {
      // Non-fatal: treat as missing
    }
  }
  return merged;
}

/** Reads one key from the env files on disk (not process.env). Returns "" if absent. */
export function readEnvKeyFromDisk(key: string, cwd: string = currentDir()): string {
  return (readEnvFiles(cwd)[key] || "").trim();
}

/**
 * Supabase server credentials: process.env first, then the env files on disk (covers the
 * first run after the setup wizard writes .env.local, before the server restarts).
 */
export function getSupabaseEnvCredentials(cwd: string = currentDir()): { url: string; serviceKey: string } {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) {
    const disk = readEnvFiles(cwd);
    url = url || disk.NEXT_PUBLIC_SUPABASE_URL || disk.SUPABASE_URL || "";
    serviceKey = serviceKey || disk.SUPABASE_SERVICE_ROLE_KEY || "";
  }
  return { url: url.trim(), serviceKey: serviceKey.trim() };
}
