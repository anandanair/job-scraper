import fs from "fs";
import path from "path";
import { spawn, execSync } from "child_process";
import { getApplicationSessionById, updateApplicationSession } from "@/lib/supabase/queries";
import { cleanupSessionDocuments } from "./pdf-materializer";

interface ActiveWorkerEntry {
  sessionId: string;
  pid: number;
  startedAt: string;
  logs: string[];
  child: any;
}

const globalForAutoApply = globalThis as unknown as {
  autoApplyWorkers?: Map<string, ActiveWorkerEntry>;
};

const activeWorkers =
  globalForAutoApply.autoApplyWorkers ||
  (globalForAutoApply.autoApplyWorkers = new Map<string, ActiveWorkerEntry>());

export function isServerlessCloudRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function pruneDeadApplyWorkers() {
  for (const [sid, entry] of activeWorkers.entries()) {
    try {
      if (entry.child && (entry.child.exitCode !== null || entry.child.killed)) {
        throw new Error("Worker exited");
      }
      process.kill(entry.pid, 0);
    } catch {
      activeWorkers.delete(sid);
    }
  }
}

export function spawnApplyWorker(sessionId: string): { pid: number } {
  pruneDeadApplyWorkers();

  if (activeWorkers.has(sessionId)) {
    return { pid: activeWorkers.get(sessionId)!.pid };
  }

  const webDir = fs.existsSync(path.resolve(process.cwd(), "scripts"))
    ? process.cwd()
    : path.resolve(process.cwd(), "web");

  const scriptPath = path.resolve(webDir, "scripts", "apply-worker.ts");
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Auto Apply worker script not found at ${scriptPath}`);
  }

  const tsxDistPath = path.resolve(webDir, "node_modules", "tsx", "dist", "cli.mjs");
  if (!fs.existsSync(tsxDistPath)) {
    throw new Error(`tsx CLI not found at ${tsxDistPath}. Run npm install in web/.`);
  }

  const child = spawn(
    process.execPath,
    [tsxDistPath, scriptPath, `--session-id=${sessionId}`],
    {
      cwd: webDir,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }
  );

  if (!child.pid) {
    throw new Error("Failed to spawn Auto Apply worker process.");
  }

  const record: ActiveWorkerEntry = {
    sessionId,
    pid: child.pid,
    startedAt: new Date().toISOString(),
    logs: [`[${new Date().toLocaleTimeString()}] Spawned apply-worker (PID: ${child.pid})`],
    child,
  };
  activeWorkers.set(sessionId, record);

  const pushLines = (prefix: string, chunk: Buffer) => {
    const text = chunk.toString();
    process.stdout.write(`[ApplyWorker:${sessionId.slice(0, 8)}] ${prefix}${text}`);
    for (const line of text.split(/\r?\n/)) {
      if (line.trim() && record.logs.length < 500) {
        record.logs.push(`${prefix}${line}`);
      }
    }
  };

  child.stdout?.on("data", (c: Buffer) => pushLines("", c));
  child.stderr?.on("data", (c: Buffer) => pushLines("[stderr] ", c));

  child.on("exit", async (code) => {
    activeWorkers.delete(sessionId);
    cleanupSessionDocuments(sessionId);

    // Reconcile orphaned active session if worker exited unexpectedly
    if (code !== 0) {
      try {
        const session = await getApplicationSessionById(sessionId);
        if (
          session &&
          ["preparing", "in_progress", "approved_to_fill"].includes(session.state)
        ) {
          await updateApplicationSession(sessionId, {
            state: "failed",
            error_message: `Browser worker exited unexpectedly (code: ${code ?? "terminated"}).`,
            completed_at: new Date().toISOString(),
          });
        }
      } catch {}
    }
  });

  return { pid: child.pid };
}

export function stopApplyWorker(sessionId: string): boolean {
  pruneDeadApplyWorkers();
  const entry = activeWorkers.get(sessionId);
  if (!entry) return false;

  try {
    if (process.platform === "win32") {
      execSync(`taskkill /pid ${entry.pid} /T /F`, { stdio: "ignore" });
    } else {
      entry.child?.kill("SIGTERM");
    }
  } catch {
    try {
      entry.child?.kill();
    } catch {}
  }

  activeWorkers.delete(sessionId);
  cleanupSessionDocuments(sessionId);
  return true;
}

export function getApplyWorkerStatus(sessionId: string): { isRunning: boolean; logs: string[] } {
  pruneDeadApplyWorkers();
  const entry = activeWorkers.get(sessionId);
  if (!entry) return { isRunning: false, logs: [] };
  return { isRunning: true, logs: [...entry.logs] };
}
