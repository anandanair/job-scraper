import path from "path";
import fs from "fs";
import { spawn, execSync } from "child_process";
import { AutomationWorkflowId } from "@/types";
import { getPackagedMode, getWebDir } from "@/lib/paths";
import { isMoveInProgress } from "@/lib/db/move/lock";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";

/**
 * Runs the background workers (find, score, tailor, clean up) as child processes of this server,
 * keeps their live logs in memory, and stops them. Shared by every API route that starts one.
 */

export interface WorkflowOptions {
  /** Skip today's limits. */
  force?: boolean;
  dryRun?: boolean;
  source?: string;
  limit?: number;
  query?: string;
  rescore?: boolean;
  /** Called once when the worker ends. `stopped`: someone stopped it. */
  onExit?: (result: { stopped: boolean }) => void;
}

/** A start that was refused, with the HTTP status to answer with. */
export class WorkflowError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly running?: RunningWorkflowRecord,
  ) {
    super(message);
  }
}

export type WorkflowStreamEvent =
  | {
      type: "init";
      isRunning: boolean;
      pid?: number;
      started_at?: string;
      completed_at?: string;
      exit_code?: number | null;
      logs: string[];
    }
  | { type: "log"; line: string }
  | { type: "exit"; exit_code: number | null };

export type WorkflowStreamListener = (event: WorkflowStreamEvent) => void;

export interface RunningWorkflowRecord {
  workflow_id: AutomationWorkflowId;
  pid: number;
  started_at: string;
  options: Omit<WorkflowOptions, "rescore" | "onExit">;
  child?: any;
  logs: string[];
  listeners?: Set<WorkflowStreamListener>;
  /** Someone stopped it, so its exit was already recorded. */
  stopped?: boolean;
  onExit?: (result: { stopped: boolean }) => void;
}

interface CompletedWorkflowRecord {
  workflow_id: AutomationWorkflowId;
  pid: number;
  started_at: string;
  completed_at: string;
  exit_code: number | null;
  logs: string[];
}

const globalForWorkflows = globalThis as unknown as {
  runningWorkflows?: Map<AutomationWorkflowId, RunningWorkflowRecord>;
  recentCompletedWorkflows?: Map<AutomationWorkflowId, CompletedWorkflowRecord>;
};

export const runningProcesses =
  globalForWorkflows.runningWorkflows ||
  (globalForWorkflows.runningWorkflows = new Map<AutomationWorkflowId, RunningWorkflowRecord>());

export const recentCompleted =
  globalForWorkflows.recentCompletedWorkflows ||
  (globalForWorkflows.recentCompletedWorkflows = new Map<AutomationWorkflowId, CompletedWorkflowRecord>());

export const SCRIPT_MAP: Record<AutomationWorkflowId, string> = {
  scrape_jobs: "scripts/scrape-jobs.ts",
  score_jobs: "scripts/score-jobs.ts",
  customize_resumes: "scripts/customize-resumes.ts",
  job_manager: "scripts/job-manager.ts",
  first_run: "scripts/first-run.ts",
};

/**
 * Synchronize early termination, failure, or user cancellation to Supabase automation_runs.
 */
async function syncTerminationToSupabase(
  workflowId: AutomationWorkflowId,
  finalStatus: "stopped" | "failed",
  reason: string,
  logs: string[],
  startedAtIso: string
) {
  if (!isSupabaseConfigured()) return;
  try {
    const supabase = createSupabaseStaticClient();
    const { data: runs } = await supabase
      .from("automation_runs")
      .select("id, started_at")
      .eq("workflow_id", workflowId)
      .eq("status", "running")
      .order("started_at", { ascending: false })
      .limit(1);

    if (runs && runs.length > 0) {
      const run = runs[0];
      const completedAt = new Date();
      const startedAt = new Date(run.started_at || startedAtIso);
      const durationSeconds = Math.max(1, Math.round((completedAt.getTime() - startedAt.getTime()) / 1000));

      await supabase
        .from("automation_runs")
        .update({
          status: finalStatus,
          completed_at: completedAt.toISOString(),
          duration_seconds: durationSeconds,
          summary: reason,
          error_message: reason,
          log_output: logs.join("\n"),
        })
        .eq("id", run.id);
    }
  } catch (err) {
    console.warn(`[TriggerWorkflow] Could not sync termination to Supabase for ${workflowId}:`, err);
  }
}

function emitWorkflowEvent(record: RunningWorkflowRecord, event: WorkflowStreamEvent) {
  if (!record.listeners || record.listeners.size === 0) return;
  for (const listener of Array.from(record.listeners)) {
    try {
      listener(event);
    } catch {
      record.listeners.delete(listener);
    }
  }
}

function appendWorkflowLog(record: RunningWorkflowRecord, line: string) {
  if (record.logs.length < 2500) {
    record.logs.push(line);
    emitWorkflowEvent(record, { type: "log", line });
  }
}

export function pruneDeadProcesses() {
  for (const [id, rec] of runningProcesses.entries()) {
    try {
      if (rec.child && (rec.child.exitCode !== null || rec.child.killed)) {
        throw new Error("Process already exited");
      }
      // process.kill(pid, 0) tests if process is alive without signaling
      process.kill(rec.pid, 0);
    } catch {
      const exitCode = rec.child?.exitCode ?? null;
      emitWorkflowEvent(rec, { type: "exit", exit_code: exitCode });
      rec.listeners?.clear();
      recentCompleted.set(id, {
        workflow_id: id,
        pid: rec.pid,
        started_at: rec.started_at,
        completed_at: new Date().toISOString(),
        exit_code: exitCode,
        logs: [...rec.logs],
      });
      runningProcesses.delete(id);

      // Asynchronously heal stuck 'running' Supabase row if process died unexpectedly
      if (exitCode !== 0) {
        const isStop = exitCode === 130;
        syncTerminationToSupabase(
          id,
          isStop ? "stopped" : "failed",
          `Process exited unexpectedly (code: ${exitCode ?? "terminated"}).`,
          rec.logs,
          rec.started_at
        ).catch(() => {});
      }
      reportExit(rec);
    }
  }
}

/** Tells the starter that the worker ended, once. */
function reportExit(record: RunningWorkflowRecord) {
  const { onExit } = record;
  record.onExit = undefined;
  onExit?.({ stopped: Boolean(record.stopped) });
}

/** Starts a worker. Throws WorkflowError when it can't. */
export function startWorkflow(workflowId: AutomationWorkflowId, options: WorkflowOptions = {}): RunningWorkflowRecord {
  if (isMoveInProgress()) {
    throw new WorkflowError("Your data is being moved. Try again in a minute.", 409);
  }

  const existing = runningProcesses.get(workflowId);
  if (existing) {
    throw new WorkflowError(`Workflow "${workflowId}" is already running (PID: ${existing.pid}).`, 409, existing);
  }

  // Resolve directories and worker entrypoint (prefer compiled .cjs in packaged builds)
  const webDir = getWebDir();
  const scriptRelative = SCRIPT_MAP[workflowId];
  const baseName = path.basename(scriptRelative, path.extname(scriptRelative));
  const compiledWorkerPath = path.resolve(webDir, "dist-workers", `${baseName}.cjs`);
  const scriptPath = path.resolve(webDir, scriptRelative);

  const args: string[] = [];
  if (fs.existsSync(/*turbopackIgnore: true*/ compiledWorkerPath)) {
    args.push(compiledWorkerPath);
  } else {
    if (!fs.existsSync(/*turbopackIgnore: true*/ scriptPath)) {
      throw new WorkflowError(`Script not found at: ${scriptPath}`, 500);
    }

    const tsxDistPath = path.resolve(webDir, "node_modules", "tsx", "dist", "cli.mjs");
    if (!fs.existsSync(tsxDistPath)) {
      throw new WorkflowError(`tsx CLI not found at: ${tsxDistPath}. Please run npm install.`, 500);
    }
    args.push(tsxDistPath, scriptPath);
  }

  const { force = false, dryRun = false, source, limit, query, rescore = false } = options;
  if (force) args.push("--force");
  if (dryRun) args.push("--dry-run");
  if (rescore) args.push("--rescore");
  if (source && source !== "all") args.push(`--source=${source}`);
  if (limit) args.push(`--limit=${limit}`);
  if (query) args.push(`--query=${query}`);

  console.log(`[TriggerWorkflow] Spawning: ${process.execPath} ${args.join(" ")} in ${webDir}`);

  const child = spawn(process.execPath, args, {
    cwd: webDir,
    env: {
      ...process.env,
      TRIGGER_TYPE: "local_web",
      ...(getPackagedMode() === "electron" ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const pid = child.pid;
  if (!pid) {
    throw new WorkflowError("Failed to spawn child worker process: PID not returned.", 500);
  }

  const record: RunningWorkflowRecord = {
    workflow_id: workflowId,
    pid,
    started_at: new Date().toISOString(),
    options: { force, dryRun, source, limit, query },
    child,
    logs: [
      `[${new Date().toLocaleTimeString()}] [INFO] Starting local worker process for ${workflowId} (PID: ${pid})...`,
    ],
    listeners: new Set<WorkflowStreamListener>(),
    onExit: options.onExit,
  };

  runningProcesses.set(workflowId, record);

  // Stream logs to console and buffer/SSE listeners for live website viewing
  child.stdout?.on("data", (chunk) => {
    const text = chunk.toString();
    process.stdout.write(`[Worker:${workflowId}] ${text}`);
    const lines = text.split(/\r?\n/).filter((l: string) => l.trim().length > 0);
    for (const line of lines) {
      appendWorkflowLog(record, line);
    }
  });

  child.stderr?.on("data", (chunk) => {
    const text = chunk.toString();
    process.stderr.write(`[Worker:${workflowId}:ERR] ${text}`);
    const lines = text.split(/\r?\n/).filter((l: string) => l.trim().length > 0);
    for (const line of lines) {
      appendWorkflowLog(record, `[stderr] ${line}`);
    }
  });

  child.on("exit", async (code, signal) => {
    // Stopped by hand: stopWorkflow already saved that, and a new run may have started since.
    if (record.stopped) return;
    console.log(`[TriggerWorkflow] Process ${pid} for ${workflowId} exited with code ${code}, signal ${signal}`);
    const exitLine = `[${new Date().toLocaleTimeString()}] [INFO] Process ${pid} completed with exit code ${code ?? 0}.`;
    appendWorkflowLog(record, exitLine);
    emitWorkflowEvent(record, { type: "exit", exit_code: code });
    record.listeners?.clear();
    recentCompleted.set(workflowId, {
      workflow_id: workflowId,
      pid,
      started_at: record.started_at,
      completed_at: new Date().toISOString(),
      exit_code: code,
      logs: [...record.logs],
    });
    runningProcesses.delete(workflowId);

    // If the process exited abnormally (non-zero exit code or signal), ensure Supabase is updated
    if (code !== 0 || signal) {
      const isStop = code === 130 || signal === "SIGTERM" || signal === "SIGINT";
      const status = isStop ? "stopped" : "failed";
      const reason = isStop
        ? `Process stopped by signal ${signal || code}.`
        : `Process exited with error code ${code ?? 1}. Check execution logs.`;
      await syncTerminationToSupabase(workflowId, status, reason, record.logs, record.started_at);
    }
    reportExit(record);
  });

  child.on("error", async (err) => {
    console.error(`[TriggerWorkflow] Process ${pid} for ${workflowId} failed:`, err);
    const errLine = `[${new Date().toLocaleTimeString()}] [ERROR] Process failed to spawn or crashed: ${err.message}`;
    appendWorkflowLog(record, errLine);
    emitWorkflowEvent(record, { type: "exit", exit_code: 1 });
    record.listeners?.clear();
    recentCompleted.set(workflowId, {
      workflow_id: workflowId,
      pid,
      started_at: record.started_at,
      completed_at: new Date().toISOString(),
      exit_code: 1,
      logs: [...record.logs],
    });
    runningProcesses.delete(workflowId);

    await syncTerminationToSupabase(
      workflowId,
      "failed",
      `Process crashed or failed to spawn: ${err.message}`,
      record.logs,
      record.started_at
    );
    reportExit(record);
  });

  return record;
}

/** Stops a running worker and saves it as stopped. Returns null when it wasn't running. */
export async function stopWorkflow(workflowId: AutomationWorkflowId): Promise<RunningWorkflowRecord | null> {
  const record = runningProcesses.get(workflowId);
  if (!record) return null;
  const pid = record.pid;
  record.stopped = true;

  console.log(`[TriggerWorkflow] Terminating running workflow ${workflowId} (PID: ${pid})`);

  if (process.platform === "win32") {
    try {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" });
    } catch {
      record.child?.kill();
    }
  } else {
    record.child?.kill("SIGTERM");
  }

  const stopLine = `[${new Date().toLocaleTimeString()}] [WARN] Process manually terminated by user.`;
  appendWorkflowLog(record, stopLine);
  emitWorkflowEvent(record, { type: "exit", exit_code: 130 });
  record.listeners?.clear();
  recentCompleted.set(workflowId, {
    workflow_id: workflowId,
    pid,
    started_at: record.started_at,
    completed_at: new Date().toISOString(),
    exit_code: 130,
    logs: [...record.logs],
  });

  runningProcesses.delete(workflowId);

  // Immediately persist 'stopped' status to Supabase automation_runs
  await syncTerminationToSupabase(
    workflowId,
    "stopped",
    `Process manually terminated by user (PID: ${pid}).`,
    record.logs,
    record.started_at
  );
  reportExit(record);

  return record;
}
