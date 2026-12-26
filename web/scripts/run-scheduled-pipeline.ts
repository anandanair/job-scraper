import "./load-env";
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";

import { getWebDir } from "../src/lib/paths";
import { appEnv } from "../src/lib/env-compat";
import { acquirePipelineLock, releasePipelineLock } from "../src/lib/system/pipeline-lock";
import { shouldUseCompiledWorker } from "../src/lib/system/compiled-worker";
import { createSupabaseStaticClient, isSupabaseConfigured } from "../src/utils/supabase/server";
import { isRunAlive, STALE_RUNNING_MS } from "../src/lib/activity/runHealth";
import { closedJobsCheckDue, tailoringDue } from "../src/lib/system/after-visit";
import { isMoveInProgress } from "../src/lib/db/move/lock";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { AppSettings } from "../src/types";

const webDir = getWebDir();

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
  // Right after setup: a short first visit, so the first jobs are there in a few minutes.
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

  if (!acquirePipelineLock()) {
    console.log("[Pipeline] Another pipeline instance is already running. Exiting.");
    return;
  }

  try {
    const supabase = createSupabaseStaticClient();
    const { data: settingsData, error } = await supabase
      .from("app_settings")
      .select(
        "automation_mode, schedule_timezone, setup_completed"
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
      const since = new Date(Date.now() - STALE_RUNNING_MS).toISOString();
      const { data, error: runningErr } = await supabase
        .from("automation_runs")
        .select("workflow_name, status, started_at, metrics")
        .eq("status", "running")
        .gte("started_at", since);
      // A run that crashed is still marked as running, but no longer says it is alive.
      const running = runningErr ? undefined : data.find((run) => isRunAlive(run, Date.now()));
      if (running) {
        console.log(
          `[Pipeline] '${running.workflow_name}' is already running (started ${running.started_at}), ` +
            "possibly from another Shortlisted install on this database. Skipping this run."
        );
        return;
      }
    }

    // 1. Apply any pending DB migrations before touching tables
    runWorkerScript("scripts/migrate.ts", [], triggerType);

    // Nothing searches, scores or tailors until the plan is approved. Closed jobs are still
    // checked, once a day (this runs hourly while it waits).
    const pause = await isPausedForPlan(supabase);
    if (pause.paused) {
      if (pause.recorded) runWorkerScript("scripts/job-manager.ts", [], triggerType);
      return;
    }

    // 2. One visit: look for jobs and check them. It does a little every hour, so there is no set time.
    const visit = (...flags: string[]) => runWorkerScript("scripts/visit.ts", ["--in-pipeline", ...flags], triggerType);
    if (firstRun) {
      visit("--first-run");
      visit("--after-first-run");
    } else {
      visit(...(isForced ? ["--now"] : []));
    }

    // 3. Resumes for jobs the user marked as interested, and a daily look at older jobs.
    if (await tailoringDue(supabase)) runWorkerScript("scripts/customize-resumes.ts", [], triggerType);
    if (await closedJobsCheckDue(supabase, settings.schedule_timezone)) runWorkerScript("scripts/job-manager.ts", [], triggerType);

    console.log("\n[Pipeline] Local automated pipeline finished.");
  } finally {
    releasePipelineLock();
  }
}

main().catch((err) => {
  console.error("[Pipeline] Fatal error:", err);
  process.exit(1);
});
