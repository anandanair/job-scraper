import fs from "fs";
import { spawn } from "child_process";
import { Pool } from "pg";
import { getDataDir, getRuntimeRoot } from "@/lib/paths";
import { getLocalAppVersion } from "@/lib/system/releases";
import { resolveWorkerCommand } from "@/lib/system/worker-command";
import { acquireLock } from "./hostLock";
import { getHostLogPath, getHostSpawnLockPath, getLocalDbRoot, HostInfo, readHostInfo } from "./paths";
import { DB_PROFILE_ENV_KEY, type DbProfile } from "./profile";

/**
 * Client side of the local database: makes sure a db-host is running, then talks to it
 * over the Postgres wire protocol (pg) and its small control HTTP API.
 *
 * Every query is sent as ONE simple-protocol message (no bind parameters). The host
 * multiplexes all clients onto a single PGlite session message by message, so an
 * extended-protocol Parse/Bind/Execute sequence could interleave with another client's.
 *
 * Each profile ("real", "demo") has its own host process, folder and connection pool.
 * Every function defaults to "real", so callers that predate the demo workspace are unchanged.
 */

const HOST_START_TIMEOUT_MS = 45_000;

interface ProfileConnection {
  hostPromise: Promise<HostInfo> | null;
  pool: Pool | null;
  poolPort: number;
  keepaliveTimer: NodeJS.Timeout | null;
}

const connections = new Map<DbProfile, ProfileConnection>();

function conn(profile: DbProfile): ProfileConnection {
  let c = connections.get(profile);
  if (!c) {
    c = { hostPromise: null, pool: null, poolPort: 0, keepaliveTimer: null };
    connections.set(profile, c);
  }
  return c;
}

function appVersion(): string {
  try {
    return getLocalAppVersion().version;
  } catch {
    return "0.0.0";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callHostControl(
  info: HostInfo,
  route: string,
  init: { method?: string; body?: BodyInit | null; timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<Response> {
  return fetch(`http://127.0.0.1:${info.controlPort}${route}`, {
    method: init.method ?? "GET",
    body: init.body ?? null,
    headers: { authorization: `Bearer ${info.token}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(init.timeoutMs ?? 2_000),
    // Node fetch needs this for streamed request bodies.
    ...(init.body && typeof init.body !== "string" ? { duplex: "half" } : {}),
  } as RequestInit);
}

async function isHealthy(info: HostInfo): Promise<boolean> {
  try {
    const res = await callHostControl(info, "/health", { timeoutMs: 1_500 });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForHostGone(info: HostInfo, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await isHealthy(info))) return;
    await sleep(200);
  }
}

/** Asks a running host to close the database and exit. Safe to call when none runs. */
export async function shutdownDbHost(timeoutMs = 5_000, profile: DbProfile = "real"): Promise<void> {
  const info = readHostInfo(profile);
  if (!info) return;
  try {
    await callHostControl(info, "/shutdown", { method: "POST", timeoutMs: 2_000 });
  } catch {
    return;
  }
  await waitForHostGone(info, timeoutMs);
  resetLocalDbConnection(profile);
}

function spawnHost(profile: DbProfile): void {
  const cmd = resolveWorkerCommand("db-host");
  if (!cmd) throw new Error("Could not find the local database program (db-host).");
  fs.mkdirSync(/*turbopackIgnore: true*/ getLocalDbRoot(profile), { recursive: true });
  const logFd = fs.openSync(/*turbopackIgnore: true*/ getHostLogPath(profile), "a");
  try {
    const child = spawn(cmd.command, cmd.args, {
      cwd: cmd.cwd,
      env: {
        ...process.env,
        ...cmd.env,
        SHORTLISTED_DATA_DIR: getDataDir(),
        SHORTLISTED_RUNTIME_DIR: getRuntimeRoot(),
        [DB_PROFILE_ENV_KEY]: profile,
      },
      detached: true,
      stdio: ["ignore", logFd, logFd],
      windowsHide: true,
    });
    child.unref();
  } finally {
    fs.closeSync(logFd);
  }
}

async function startOrFindHost(profile: DbProfile): Promise<HostInfo> {
  const version = appVersion();
  const existing = readHostInfo(profile);
  if (existing && (await isHealthy(existing))) {
    if (existing.appVersion === version) return existing;
    // Left over from a previous app version: replace it so migrations and code match.
    await shutdownDbHost(10_000, profile);
  }

  const spawnLock = acquireLock(getHostSpawnLockPath(profile), { staleMs: HOST_START_TIMEOUT_MS });
  try {
    if (spawnLock) {
      const again = readHostInfo(profile);
      if (!(again && again.appVersion === version && (await isHealthy(again)))) spawnHost(profile);
    }
    const deadline = Date.now() + HOST_START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const info = readHostInfo(profile);
      if (info && (await isHealthy(info))) return info;
      await sleep(250);
    }
  } finally {
    spawnLock?.release();
  }
  throw new Error(
    `The local database did not start. Details are in ${getHostLogPath(profile)}.`
  );
}

/** Starts the db-host when needed and returns how to reach it (cached per process). */
export function ensureDbHost(profile: DbProfile = "real"): Promise<HostInfo> {
  const c = conn(profile);
  if (!c.hostPromise) {
    c.hostPromise = startOrFindHost(profile).catch((err) => {
      c.hostPromise = null;
      throw err;
    });
  }
  return c.hostPromise;
}

/** Forgets the cached host and pool (after a restart, restore or connection loss). */
export function resetLocalDbConnection(profile: DbProfile = "real"): void {
  const c = conn(profile);
  c.hostPromise = null;
  if (c.pool) {
    const old = c.pool;
    c.pool = null;
    c.poolPort = 0;
    old.end().catch(() => {});
  }
}

async function getPool(profile: DbProfile): Promise<Pool> {
  const info = await ensureDbHost(profile);
  const c = conn(profile);
  if (c.pool && c.poolPort === info.pgPort) return c.pool;
  if (c.pool) c.pool.end().catch(() => {});
  const pool = new Pool({
    host: "127.0.0.1",
    port: info.pgPort,
    user: "postgres",
    database: "postgres",
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Workers exit on their own instead of waiting for idle connections.
    allowExitOnIdle: true,
  });
  pool.on("error", () => {
    // A dropped idle connection (host restart); the next query reconnects.
  });
  c.pool = pool;
  c.poolPort = info.pgPort;
  return pool;
}

function isConnectionError(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  return (
    ["ECONNREFUSED", "ECONNRESET", "EPIPE", "ETIMEDOUT"].includes(e?.code ?? "") ||
    /Connection terminated|connection timeout|Client has encountered a connection error|Too many connections/i.test(
      e?.message ?? ""
    )
  );
}

export interface SimpleQueryResult {
  rows: Record<string, unknown>[];
}

/**
 * Runs one SQL text (no bind parameters; values must already be escaped literals).
 * Reconnects once when the host went away, e.g. after it was restarted.
 */
export async function runLocalSql(sql: string, profile: DbProfile = "real"): Promise<SimpleQueryResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      const p = await getPool(profile);
      const result = await p.query(sql);
      const last = Array.isArray(result) ? result[result.length - 1] : result;
      return { rows: (last?.rows ?? []) as Record<string, unknown>[] };
    } catch (err) {
      if (attempt >= 2 || !isConnectionError(err)) throw err;
      resetLocalDbConnection(profile);
    }
  }
}

/**
 * Keeps one query flowing every minute so the host does not idle out while the app
 * (the long-lived Next server) is open. Idempotent.
 */
export function startKeepalive(intervalMs = 60_000, profile: DbProfile = "real"): void {
  const c = conn(profile);
  if (c.keepaliveTimer) return;
  c.keepaliveTimer = setInterval(() => {
    runLocalSql("SELECT 1", profile).catch(() => {});
  }, intervalMs);
  c.keepaliveTimer.unref?.();
}

/** Lets the host idle out (after the data moved to Supabase, or the demo was closed). */
export function stopKeepalive(profile: DbProfile = "real"): void {
  const c = conn(profile);
  if (c.keepaliveTimer) clearInterval(c.keepaliveTimer);
  c.keepaliveTimer = null;
}
