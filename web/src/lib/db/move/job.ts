import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as WebReadableStream } from "stream/web";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRunAlive } from "@/lib/activity/runHealth";
import { getDbMode, isLocalDbSupported } from "@/lib/db/mode";
import { writeDbMode, writeEnvFiles } from "@/lib/setup/envWriter";
import { getMigrationStatus } from "@/lib/setup/migrations";
import { runPendingMigrations } from "@/lib/setup/runMigrations";
import { notifyDesktopControl } from "@/lib/system/desktop-control";
import { registerLocalSchedule } from "@/lib/system/local-scheduler";
import { getLocalSupabaseClient, resetLocalSchemaCache } from "../local/client";
import {
  callHostControl,
  ensureDbHost,
  resetLocalDbConnection,
  startKeepalive,
  stopKeepalive,
} from "../local/hostClient";
import { getLocalDbBackupsDir } from "../local/paths";
import { copyAllData, countRows, MoveError, type CopyProgress, type TableCounts } from "./copy";
import { clearMoveLock, isMoveInProgress, writeMoveLock } from "./lock";
import {
  clearPendingTarget,
  createTargetClient,
  getEnvSupabaseTarget,
  getPendingTarget,
  targetHost,
  type SupabaseTarget,
} from "./target";

/**
 * Moving all data between Supabase and the local database (Settings → Data). One move at a
 * time, run in the background of the Next server; the browser polls its status.
 *
 * The source is only read. Nothing switches until every table is copied and the counts
 * match, so a failure leaves the app on the database it was using.
 */

export type MoveDirection = "to-supabase" | "to-local";
export type MoveState = "checking" | "backing-up" | "copying" | "switching" | "done" | "failed";

export interface MoveSummary {
  jobs: number;
  resumes: number;
  total: number;
}

export interface MoveCheck {
  direction: MoveDirection;
  /** Why the move can't start now, or null. */
  problem: string | null;
  source: MoveSummary | null;
  dest: MoveSummary | null;
  destHasData: boolean;
  /** Where the data goes (Supabase host), for the confirm step. */
  targetHost: string | null;
  /** The Supabase project in the env files, offered as "Use your previous project". */
  previousSupabase: { host: string } | null;
  automationMode: string | null;
}

export interface MoveStatus {
  direction: MoveDirection;
  state: MoveState;
  table: string | null;
  phase: CopyProgress["phase"] | null;
  done: number;
  total: number;
  error: string | null;
  /** Things that went wrong after the switch (the move itself succeeded). */
  warnings: string[];
  backupPath: string | null;
  /** The fork's Actions page, when cloud runs may still be scheduled there. */
  githubActionsUrl: string | null;
  startedAt: string;
  finishedAt: string | null;
  revalidated?: boolean;
}

export interface StartMoveOptions {
  /** to-supabase: use the project in the env files instead of the one just connected. */
  usePrevious?: boolean;
}

const store = globalThis as typeof globalThis & { __shortlistedMoveStatus?: MoveStatus | null };

export function getMoveStatus(): MoveStatus | null {
  return store.__shortlistedMoveStatus ?? null;
}

function isRunning(status: MoveStatus | null): boolean {
  return Boolean(status && status.state !== "done" && status.state !== "failed");
}

// ---------------------------------------------------------------------------------------------
// Sides of a move

interface MoveSides {
  source: SupabaseClient;
  dest: SupabaseClient;
  /** The Supabase side (target for to-supabase, source for to-local). */
  supabase: SupabaseTarget;
}

async function localClient(): Promise<SupabaseClient> {
  await ensureDbHost();
  return getLocalSupabaseClient();
}

function resolveTarget(direction: MoveDirection, options: StartMoveOptions): SupabaseTarget | null {
  if (direction === "to-local") return getEnvSupabaseTarget();
  return options.usePrevious ? getEnvSupabaseTarget() : getPendingTarget();
}

async function resolveSides(direction: MoveDirection, options: StartMoveOptions): Promise<MoveSides> {
  if (!isLocalDbSupported()) {
    throw new MoveError("This installation can't keep data on the computer.");
  }
  const mode = getDbMode();
  if (direction === "to-supabase" && mode !== "local") {
    throw new MoveError("Your data is not on this computer.");
  }
  if (direction === "to-local" && mode !== "supabase") {
    throw new MoveError("Your data is not in Supabase.");
  }
  const target = resolveTarget(direction, options);
  if (!target) {
    throw new MoveError(
      direction === "to-local" ? "Your Supabase keys are missing." : "Connect a Supabase project first."
    );
  }
  const supabase = createTargetClient(target);
  const local = await localClient();
  return direction === "to-supabase"
    ? { source: local, dest: supabase, supabase: target }
    : { source: supabase, dest: local, supabase: target };
}

function summarize(counts: TableCounts): MoveSummary {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return { jobs: counts.jobs ?? 0, resumes: counts.customized_resumes ?? 0, total };
}

/** True when the database holds anything the user made (settings and presets don't count). */
function hasUserData(counts: TableCounts): boolean {
  return Object.entries(counts).some(
    ([table, n]) => n > 0 && !["app_settings", "resume_style_settings", "linkedin_geo_locations"].includes(table)
  );
}

async function hasActiveRun(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client
    .from("automation_runs")
    .select("status, started_at, metrics")
    .eq("status", "running");
  if (error) return false; // no table yet: nothing can be running
  const now = Date.now();
  return (data ?? []).some((run) => isRunAlive(run, now));
}

async function schemaProblem(client: SupabaseClient, side: "source" | "dest", where: string): Promise<string | null> {
  const status = await getMigrationStatus(client, true);
  if (status.state === "unreachable") return `Couldn't reach ${where}: ${status.error || "no answer"}.`;
  if (status.state !== "pending") return null;
  if (side === "source") {
    return `${where} needs a database update first. Restart Shortlisted and try again.`;
  }
  // The destination is migrated at the start of the move; it only needs the migration helper.
  return status.boosterAvailable
    ? null
    : `${where} doesn't have Shortlisted's tables yet. Connect it again to set them up.`;
}

async function readAutomation(client: SupabaseClient): Promise<{
  automation_mode: string | null;
  github_repo_owner: string | null;
  github_repo_name: string | null;
}> {
  const { data } = await client
    .from("app_settings")
    .select("automation_mode, github_repo_owner, github_repo_name")
    .limit(1)
    .maybeSingle();
  return {
    automation_mode: data?.automation_mode ?? null,
    github_repo_owner: data?.github_repo_owner ?? null,
    github_repo_name: data?.github_repo_name ?? null,
  };
}

// ---------------------------------------------------------------------------------------------
// Check

export async function checkMove(direction: MoveDirection, options: StartMoveOptions = {}): Promise<MoveCheck> {
  const previous = getEnvSupabaseTarget();
  const base: MoveCheck = {
    direction,
    problem: null,
    source: null,
    dest: null,
    destHasData: false,
    targetHost: null,
    previousSupabase: previous && direction === "to-supabase" ? { host: targetHost(previous) } : null,
    automationMode: null,
  };

  if (isRunning(getMoveStatus()) || isMoveInProgress()) {
    return { ...base, problem: "Your data is already being moved." };
  }

  let sides: MoveSides;
  try {
    sides = await resolveSides(direction, options);
  } catch (err) {
    return { ...base, problem: err instanceof Error ? err.message : String(err) };
  }
  base.targetHost = direction === "to-supabase" ? targetHost(sides.supabase) : null;

  const sourceName = direction === "to-supabase" ? "The database on this computer" : "Your Supabase project";
  const destName = direction === "to-supabase" ? "This Supabase project" : "The database on this computer";
  const problem =
    (await schemaProblem(sides.source, "source", sourceName)) ??
    (await schemaProblem(sides.dest, "dest", destName));
  if (problem) return { ...base, problem };

  try {
    const [sourceCounts, destCounts] = await Promise.all([countRows(sides.source), countRows(sides.dest)]);
    base.source = summarize(sourceCounts);
    base.dest = summarize(destCounts);
    base.destHasData = hasUserData(destCounts);
  } catch (err) {
    return { ...base, problem: err instanceof Error ? err.message : String(err) };
  }

  base.automationMode = (await readAutomation(sides.source)).automation_mode;

  if ((await hasActiveRun(sides.source)) || (await hasActiveRun(sides.dest))) {
    return { ...base, problem: "A run is in progress. Wait for it to finish, then try again." };
  }
  return base;
}

// ---------------------------------------------------------------------------------------------
// Move

function update(patch: Partial<MoveStatus>): void {
  const current = store.__shortlistedMoveStatus;
  if (current) store.__shortlistedMoveStatus = { ...current, ...patch };
}

async function backUpLocal(): Promise<string> {
  const info = await ensureDbHost();
  const res = await callHostControl(info, "/export", { method: "POST", timeoutMs: 5 * 60_000 });
  if (!res.ok || !res.body) throw new MoveError(`Couldn't back up the database on this computer (HTTP ${res.status}).`);
  const dir = getLocalDbBackupsDir();
  fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(dir, `db-before-move-${stamp}.tar.gz`);
  await pipeline(
    Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>),
    fs.createWriteStream(/*turbopackIgnore: true*/ file)
  );
  return file;
}

async function afterMoveToLocal(sides: MoveSides): Promise<void> {
  const warnings: string[] = [];

  // Cloud workflows on the user's GitHub fork skip once they see this marker.
  const { error: markerError } = await sides.source
    .from("app_settings")
    .update({ data_moved_to_local_at: new Date().toISOString() })
    .not("id", "is", null);
  if (markerError) warnings.push(`Couldn't tell cloud runs that your data moved: ${markerError.message}`);

  const automation = await readAutomation(sides.dest);
  if (automation.github_repo_owner && automation.github_repo_name) {
    update({
      githubActionsUrl: `https://github.com/${automation.github_repo_owner}/${automation.github_repo_name}/actions`,
    });
  }
  if (automation.automation_mode === "github") {
    // GitHub can't reach this computer: run on the same schedule here instead.
    const { error } = await sides.dest
      .from("app_settings")
      .update({ automation_mode: "local", updated_at: new Date().toISOString() })
      .not("id", "is", null);
    const reg = registerLocalSchedule();
    if (error || !reg.success) {
      warnings.push(
        `Couldn't turn on runs on this computer: ${error?.message || reg.error}. Turn them on in Settings → Schedule & Limits.`
      );
    } else {
      await notifyDesktopControl("/scheduler/enable");
    }
  }
  if (warnings.length) update({ warnings: [...(getMoveStatus()?.warnings ?? []), ...warnings] });
}

async function runMove(direction: MoveDirection, options: StartMoveOptions): Promise<void> {
  writeMoveLock();
  try {
    const sides = await resolveSides(direction, options);

    if (direction === "to-supabase") {
      const migrated = await runPendingMigrations(sides.dest, true);
      if (!migrated.ok) {
        throw new MoveError(`Couldn't update the Supabase project's tables: ${migrated.reason || "unknown error"}`);
      }
    }

    if (direction === "to-local" && hasUserData(await countRows(sides.dest))) {
      update({ state: "backing-up" });
      update({ backupPath: await backUpLocal() });
    }

    update({ state: "copying" });
    const skippedColumns: string[] = [];
    await copyAllData(sides.source, sides.dest, {
      clearMovedMarker: direction === "to-supabase",
      onSkippedColumn: (table, column) => skippedColumns.push(`${table}.${column}`),
      onProgress: (p) => update({ table: p.table, phase: p.phase, done: p.done, total: p.total }),
    });

    if (skippedColumns.length) {
      const where = direction === "to-supabase" ? "on this computer" : "in your Supabase project";
      update({
        warnings: [
          `Left out ${skippedColumns.length === 1 ? "a field" : "fields"} this version of Shortlisted doesn't use: ` +
            `${skippedColumns.join(", ")}. ${skippedColumns.length === 1 ? "It stays" : "They stay"} in the copy ${where}.`,
        ],
      });
    }

    update({ state: "switching", table: null, phase: null });
    if (direction === "to-supabase") {
      writeEnvFiles({
        supabaseUrl: sides.supabase.url,
        serviceRoleKey: sides.supabase.serviceRoleKey,
        anonKey: sides.supabase.anonKey ?? undefined,
      });
      stopKeepalive();
      clearPendingTarget();
    } else {
      writeDbMode("local");
      resetLocalSchemaCache();
      startKeepalive();
      await afterMoveToLocal(sides);
    }

    update({ state: "done", finishedAt: new Date().toISOString() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[data/move]", message);
    update({ state: "failed", error: message, finishedAt: new Date().toISOString() });
    if (direction === "to-local") {
      // The local database was written to; drop cached schema details before the next use.
      resetLocalSchemaCache();
      resetLocalDbConnection();
    }
  } finally {
    clearMoveLock();
  }
}

/** Starts a move in the background. Throws MoveError when one is already running. */
export function startMove(direction: MoveDirection, options: StartMoveOptions = {}): MoveStatus {
  if (isRunning(getMoveStatus()) || isMoveInProgress()) {
    throw new MoveError("Your data is already being moved.");
  }
  const status: MoveStatus = {
    direction,
    state: "checking",
    table: null,
    phase: null,
    done: 0,
    total: 0,
    error: null,
    warnings: [],
    backupPath: null,
    githubActionsUrl: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  store.__shortlistedMoveStatus = status;
  void runMove(direction, options);
  return status;
}
