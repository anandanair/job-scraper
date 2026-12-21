/**
 * Shortlisted local database host.
 *
 * One detached process per database folder owns the PGlite database and shares it with every
 * other Shortlisted process (the app server, the scheduled pipeline, workers) over the
 * Postgres wire protocol on 127.0.0.1. Clients start it on demand (lib/db/local/hostClient.ts);
 * it exits after a quiet period, on /shutdown, or on SIGINT/SIGTERM, always closing the
 * database cleanly.
 *
 * Control API (127.0.0.1, Bearer token from db-host.json):
 *   GET  /health    -> { ok, appVersion, pgliteVersion }
 *   POST /shutdown  -> closes the database and exits
 *   POST /export    -> gzipped tarball of the data folder
 *   POST /restore   -> body: a tarball from /export; replaces the database
 *
 * SHORTLISTED_DB_PROFILE=demo starts the host for the demo workspace instead: its own
 * folder (<metaDir>/demo/), lock and db-host.json (see lib/db/local/paths.ts).
 */
import crypto from "crypto";
import fs from "fs";
import http from "http";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  bootstrapLocalDatabase,
  pruneChangeLog,
  vacuumHotTables,
} from "../src/lib/db/local/bootstrap";
import { acquireLock, HeldLock } from "../src/lib/db/local/hostLock";
import {
  getHostInfoPath,
  getHostLockPath,
  getLocalDbBackupsDir,
  getLocalDbDir,
  getLocalDbRoot,
  getPgliteStampPath,
  HostInfo,
} from "../src/lib/db/local/paths";
import { compareVersions, PGLITE_VERSION } from "../src/lib/db/local/version";
import { getFullInitSql } from "../src/lib/setup/schema";
import { getLocalAppVersion } from "../src/lib/system/releases";
import { appEnv } from "../src/lib/env-compat";
import { processDbProfile } from "../src/lib/db/local/profile";

const IDLE_EXIT_MS = Number(appEnv("DB_HOST_IDLE_MS")) || 15 * 60_000;
const IDLE_CHECK_MS = Math.min(30_000, Math.max(1_000, Math.floor(IDLE_EXIT_MS / 4)));
const PRUNE_EVERY_MS = 60_000;
const VACUUM_EVERY_MS = 6 * 60 * 60_000;
const MAX_CONNECTIONS = 100;
const MAX_RESTORE_BYTES = 2 * 1024 * 1024 * 1024;

function log(message: string, ...rest: unknown[]): void {
  console.log(`[db-host ${new Date().toISOString()}] ${message}`, ...rest);
}

let lock: HeldLock | null = null;
let db: PGlite | null = null;
let socketServer: PGLiteSocketServer | null = null;
let controlServer: http.Server | null = null;
let info: HostInfo | null = null;
let shuttingDown = false;
let busy: Promise<unknown> = Promise.resolve();
let lastActiveAt = Date.now();
const timers: NodeJS.Timeout[] = [];

/** Serializes maintenance, export and restore. */
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = busy.then(fn, fn);
  busy = run.catch(() => {});
  return run;
}

function appVersion(): string {
  try {
    return getLocalAppVersion().version;
  } catch {
    return "0.0.0";
  }
}

function writeFileAtomic(file: string, content: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmp, file);
}

function dirHasData(dir: string): boolean {
  try {
    return fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

function dateStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/**
 * Protects the data folder across PGlite upgrades: refuses data from a newer PGlite, and
 * keeps a copy of the folder before a different version opens it for the first time.
 */
function checkPgliteStamp(dbDir: string): void {
  if (!dirHasData(dbDir)) return;
  let stamp = "";
  try {
    stamp = fs.readFileSync(getPgliteStampPath(), "utf-8").trim();
  } catch {
    return;
  }
  if (!stamp || stamp === PGLITE_VERSION) return;
  if (compareVersions(stamp, PGLITE_VERSION) > 0) {
    throw new Error(
      `Your data was saved by a newer version of Shortlisted (database ${stamp}). Update Shortlisted to open it.`
    );
  }
  const copy = path.join(getLocalDbBackupsDir(), `db-${stamp}-${dateStamp()}`);
  fs.mkdirSync(getLocalDbBackupsDir(), { recursive: true });
  fs.cpSync(dbDir, copy, { recursive: true });
  log(`Database written by PGlite ${stamp}; kept a copy at ${copy} before opening with ${PGLITE_VERSION}.`);
}

async function openDatabase(dbDir: string): Promise<PGlite> {
  fs.mkdirSync(dbDir, { recursive: true });
  checkPgliteStamp(dbDir);
  const instance = await PGlite.create(dbDir);
  const result = await bootstrapLocalDatabase(instance, getFullInitSql());
  if (result.created) log("Created a new database.");
  if (result.appliedMigrations.length) log(`Applied ${result.appliedMigrations.join(", ")}`);
  writeFileAtomic(getPgliteStampPath(), PGLITE_VERSION);
  return instance;
}

async function startSocketServer(instance: PGlite, port: number): Promise<PGLiteSocketServer> {
  const server = new PGLiteSocketServer({
    db: instance,
    host: "127.0.0.1",
    port,
    maxConnections: MAX_CONNECTIONS,
  });
  await server.start();
  return server;
}

function socketPort(server: PGLiteSocketServer): number {
  const conn = server.getServerConn();
  return Number(conn.slice(conn.lastIndexOf(":") + 1));
}

function writeHostInfo(): void {
  if (info) writeFileAtomic(getHostInfoPath(), JSON.stringify(info, null, 2));
}

function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Backup file is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function authorized(req: http.IncomingMessage): boolean {
  const header = req.headers.authorization || "";
  const expected = Buffer.from(`Bearer ${info?.token ?? ""}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

async function exportDatabase(): Promise<Buffer> {
  return exclusive(async () => {
    if (!db) throw new Error("Database is not open.");
    const file = await db.dumpDataDir("gzip");
    return Buffer.from(await file.arrayBuffer());
  });
}

/**
 * Replaces the database with a backup. The backup is opened and checked in a separate
 * folder first; the current data is kept as db.before-restore until the next restore.
 */
async function restoreDatabase(tarball: Buffer): Promise<void> {
  await exclusive(async () => {
    const root = getLocalDbRoot();
    const dbDir = getLocalDbDir();
    const stagingDir = path.join(root, "db-restore-staging");
    fs.rmSync(stagingDir, { recursive: true, force: true });

    try {
      const staged = await PGlite.create(stagingDir, { loadDataDir: new Blob([new Uint8Array(tarball)]) });
      try {
        await staged.query("SELECT count(*) FROM public.schema_migrations");
      } finally {
        await staged.close();
      }
    } catch (err) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
      throw new Error(`That file is not a Shortlisted backup (${(err as Error).message}).`);
    }

    const port = socketServer ? socketPort(socketServer) : 0;
    await socketServer?.stop();
    socketServer = null;
    await db?.close();
    db = null;

    const keep = path.join(getLocalDbBackupsDir(), "db.before-restore");
    fs.mkdirSync(getLocalDbBackupsDir(), { recursive: true });
    fs.rmSync(keep, { recursive: true, force: true });
    fs.renameSync(dbDir, keep);
    fs.renameSync(stagingDir, dbDir);

    db = await openDatabase(dbDir);
    try {
      socketServer = await startSocketServer(db, port);
    } catch {
      socketServer = await startSocketServer(db, 0);
    }
    if (info) {
      info.pgPort = socketPort(socketServer);
      writeHostInfo();
    }
    log(`Restored a backup; previous data kept at ${keep}.`);
  });
}

function startControlServer(): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    if (!authorized(req)) return sendJson(res, 401, { error: "unauthorized" });
    lastActiveAt = Date.now();
    try {
      if (req.method === "GET" && req.url === "/health") {
        return sendJson(res, 200, { ok: true, appVersion: info?.appVersion, pgliteVersion: PGLITE_VERSION });
      }
      if (req.method === "POST" && req.url === "/shutdown") {
        sendJson(res, 200, { ok: true });
        setImmediate(() => void shutdown("requested"));
        return;
      }
      if (req.method === "POST" && req.url === "/export") {
        const data = await exportDatabase();
        res.writeHead(200, { "content-type": "application/gzip", "content-length": String(data.length) });
        res.end(data);
        return;
      }
      if (req.method === "POST" && req.url === "/restore") {
        const body = await readBody(req, MAX_RESTORE_BYTES);
        await restoreDatabase(body);
        return sendJson(res, 200, { ok: true });
      }
      sendJson(res, 404, { error: "not found" });
    } catch (err) {
      log(`Control ${req.method} ${req.url} failed:`, err);
      sendJson(res, 500, { error: (err as Error).message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function shutdown(reason: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Shutting down (${reason}).`);
  for (const t of timers) clearInterval(t);
  try {
    await busy;
  } catch {
    // finish shutting down regardless
  }
  try {
    await socketServer?.stop();
  } catch (err) {
    log("Socket server stop failed:", err);
  }
  try {
    controlServer?.close();
  } catch {
    // ignore
  }
  try {
    await db?.close();
  } catch (err) {
    log("Database close failed:", err);
  }
  try {
    const current = JSON.parse(fs.readFileSync(getHostInfoPath(), "utf-8")) as HostInfo;
    if (current.pid === process.pid) fs.rmSync(getHostInfoPath(), { force: true });
  } catch {
    // no info file
  }
  lock?.release();
  process.exit(exitCode);
}

function startTimers(): void {
  timers.push(
    setInterval(() => {
      void exclusive(async () => {
        if (db) await pruneChangeLog(db);
      }).catch((err) => log("Pruning change_log failed:", err));
    }, PRUNE_EVERY_MS)
  );
  timers.push(
    setInterval(() => {
      void exclusive(async () => {
        if (db) await vacuumHotTables(db);
      }).catch((err) => log("VACUUM failed:", err));
    }, VACUUM_EVERY_MS)
  );
  timers.push(
    setInterval(() => {
      const stats = socketServer?.getStats();
      if (stats && (stats.activeConnections > 0 || stats.queuedQueries > 0)) lastActiveAt = Date.now();
      if (Date.now() - lastActiveAt > IDLE_EXIT_MS) void shutdown("idle");
    }, IDLE_CHECK_MS)
  );
}

async function main(): Promise<void> {
  fs.mkdirSync(getLocalDbRoot(), { recursive: true });
  lock = acquireLock(getHostLockPath());
  if (!lock) {
    log("Another database host is already running for this data folder; exiting.");
    return;
  }

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("uncaughtException", (err) => {
    log("Uncaught error:", err);
    void shutdown("error", 1);
  });
  process.on("unhandledRejection", (err) => {
    log("Unhandled rejection:", err);
  });

  const dbDir = getLocalDbDir();
  log(`Opening ${dbDir} (PGlite ${PGLITE_VERSION}, ${processDbProfile()} data).`);
  db = await openDatabase(dbDir);
  socketServer = await startSocketServer(db, 0);
  controlServer = await startControlServer();
  const address = controlServer.address();
  if (!address || typeof address !== "object") throw new Error("Control server has no address.");

  info = {
    pid: process.pid,
    pgPort: socketPort(socketServer),
    controlPort: address.port,
    token: crypto.randomBytes(24).toString("hex"),
    appVersion: appVersion(),
    pgliteVersion: PGLITE_VERSION,
    startedAt: new Date().toISOString(),
  };
  writeHostInfo();
  startTimers();
  log(`Ready on 127.0.0.1:${info.pgPort} (control ${info.controlPort}).`);
}

main().catch((err) => {
  log("Failed to start:", err);
  void shutdown("startup failure", 1);
});
