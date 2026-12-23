import "./load-env";
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";

import { getDataDir, getWebDir } from "../src/lib/paths";
import { appEnv } from "../src/lib/env-compat";
import { getMetaDir } from "../src/lib/meta-dir";
import { shouldUseCompiledWorker } from "../src/lib/system/compiled-worker";
import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";
import { evaluateSchedule } from "../src/lib/schedule-utils";
import { isMoveInProgress } from "../src/lib/db/move/lock";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { AppSettings } from "../src/types";

const webDir = getWebDir();
const dataDir = getDataDir();

interface LockPayload {
  pid: number;
  startedAt: string;
}

function isPidAlive(pid: number): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock(lockPath: string): boolean {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  if (fs.existsSync(lockPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(lockPath, "utf-8")) as LockPayload;
      const ageMs = Date.now() - new Date(existing.startedAt).getTime();
      if (isPidAlive(existing.pid) && ageMs < 2 * 60 * 60 * 1000) {
        return false;
      }
    } catch {
      // Stale/corrupted lock -> overwrite
    }
  }

  fs.writeFileSync(
    lockPath,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }),
    "utf-8"
  );
  return true;
}

function releaseLock(lockPath: string) {
  try {
    if (fs.existsSync(lockPath)) {
      const data = JSON.parse(fs.readFileSync(lockPath, "utf-8")) as LockPayload;
      if (data.pid === process.pid) {
        fs.unlinkSync(lockPath);
      }
    }
  } catch {
    // ignore
  }
}

function runWorkerScript(scriptRelPath: string, args: string[], triggerType: string): number {
  const baseName = path.basename(scriptRelPath, path.extname(scriptRelPath));
  const compiledWorker = path.join(webDir, "dist-workers", `${baseName}.cjs`);
  const tsxCli = path.join(webDir, "node_modules", "tsx", "dist", "cli.mjs");

  let cmd = "npx";
  let cmdArgs: string[] = ["tsx", scriptRelPath, ...args];
  if (shouldUseCompiledWorker(compiledWorker, webDir, fs.existsSync(tsxCli))) {
    cmd = process.execPath;
    cmdArgs = [compiledWorker, ...args];
  } else if (fs.existsSync(tsxCli)) {
    cmd = process.execPath;
    cmdArgs = [tsxCli, scriptRelPath, ...args];
  }

  console.log(`\n[Pipeline] Running ${scriptRelPath} ${args.join(" ")}...`);
  const res = spawnSync(cmd, cmdArgs, {
    cwd: webDir,
    env: {
      ...process.env,
      TRIGGER_TYPE: triggerType,
      ...(appEnv("PACKAGED") === "electron"
        ? { ELECTRON_RUN_AS_NODE: "1" }
        : {}),
    },
    stdio: "inherit",
    shell: process.platform === "win32" && cmd === "npx",
  });

  if (res.status !== 0) {
    console.warn(`[Pipeline] Step ${scriptRelPath} exited with status ${res.status}`);
  }
  return res.status ?? 1;
}

async function main() {
  const args = process.argv.slice(2);
  const isForced = args.includes("--force") || args.includes("-f");
  const forceScrape = args.includes("--force-scrape");
  // Right after setup: a quick first batch (all sites at once, small limits) before the normal run.
  const firstRun = args.includes("--first-run");
  const triggerType = isForced ? "local_web" : "schedule";

  console.log("============================================================");
  console.log(`  Shortlisted Local Scheduled Pipeline (${new Date().toISOString()})`);
  console.log("============================================================");

  if (!isSupabaseConfigured()) {
    console.log("[Pipeline] Supabase is not configured yet. Skipping scheduled run.");
    return;
  }

  if (isMoveInProgress()) {
    console.log("[Pipeline] Your data is being moved to another database. Skipping this run.");
    return;
  }

  const lockPath = path.join(getMetaDir(dataDir), "pipeline.lock");
  if (!acquireLock(lockPath)) {
    console.log("[Pipeline] Another pipeline instance is already running. Exiting.");
    return;
  }

  try {
    const supabase = createSupabaseStaticClient();
    const { data: settingsData, error } = await supabase
      .from("app_settings")
      .select(
        "automation_mode, github_repo_owner, schedule_timezone, schedule_hour, schedule_minute, last_scraped_at, setup_completed"
      )
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn("[Pipeline] Could not load app_settings:", error.message);
      return;
    }

    const settings = (settingsData || {}) as Partial<AppSettings>;

    if (!isForced) {
      if (settings.setup_completed === false) {
        console.log("[Pipeline] Setup wizard is not yet completed. Skipping.");
        return;
      }

      if (settings.automation_mode === "github" || settings.automation_mode === "manual") {
        console.log(
          `[Pipeline] automation_mode is '${settings.automation_mode}'. Skipping local scheduled run.`
        );
        return;
      }
    }

    // The file lock only covers this install. A second install sharing the same
    // database (e.g. an old Git install's OS schedule next to the Desktop app's tray
    // scheduler) has its own lock, so also skip when the database shows a run in flight.
    if (!isForced) {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { data: running, error: runningErr } = await supabase
        .from("automation_runs")
        .select("id, workflow_name, started_at")
        .eq("status", "running")
        .gte("started_at", since)
        .limit(1);
      if (!runningErr && running && running.length > 0) {
        console.log(
          `[Pipeline] '${running[0].workflow_name}' is already running (started ${running[0].started_at}), ` +
            "possibly from another Shortlisted install on this database. Skipping this run."
        );
        return;
      }
    }

    // 1. Apply any pending DB migrations before touching tables
    runWorkerScript("scripts/migrate.ts", [], triggerType);

    // 2. Evaluate schedule window (supports missed-window catch-up)
    const evaluation = evaluateSchedule(
      settings,
      isForced ? "workflow_dispatch" : "schedule"
    );
    console.log(`[Pipeline] Schedule evaluation: ${evaluation.reason}`);

    if (!evaluation.shouldRun && !isForced) {
      console.log("[Pipeline] Not within scheduled scrape window yet. Exiting cleanly.");
      return;
    }

    // Nothing searches, scores or tailors until the plan is approved. Closed jobs are still
    // checked, once a day (this runs hourly while it waits).
    const pause = await isPausedForPlan(supabase);
    if (pause.paused) {
      if (pause.recorded) runWorkerScript("scripts/job-manager.ts", [], triggerType);
      return;
    }

    // 3. (First run only) quick first batch, then Scrape -> Score -> Customize -> Manage.
    //    The normal scrape then fills in the rest of today's allowance, skipping jobs already found.
    if (firstRun) {
      runWorkerScript("scripts/first-run.ts", [], triggerType);
    }
    const scrapeArgs = forceScrape ? ["--force"] : [];
    runWorkerScript("scripts/scrape-jobs.ts", scrapeArgs, triggerType);
    runWorkerScript("scripts/score-jobs.ts", [], triggerType);
    runWorkerScript("scripts/customize-resumes.ts", [], triggerType);
    runWorkerScript("scripts/job-manager.ts", [], triggerType);

    console.log("\n[Pipeline] Local automated pipeline finished.");
  } finally {
    releaseLock(lockPath);
  }
}

main().catch((err) => {
  console.error("[Pipeline] Fatal error:", err);
  process.exit(1);
});
