import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { migrateMetaDir } from "./migrate";

export interface TraySchedulerConfig {
  enabled: boolean;
  updatedAt?: string;
}

export class DesktopScheduler {
  private timer: NodeJS.Timeout | null = null;
  private startupTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly opts: {
      runtimeRoot: string;
      dataDir: string;
      onStateChange?: () => void;
    }
  ) {}

  private get metaDir(): string {
    return migrateMetaDir(this.opts.dataDir);
  }

  private get configPath(): string {
    return path.join(this.metaDir, "tray-schedule.json");
  }

  private get logPath(): string {
    return path.join(this.metaDir, "scheduler.log");
  }

  private get webDir(): string {
    return path.join(this.opts.runtimeRoot, "web");
  }

  private get compiledPipelinePath(): string {
    return path.join(this.webDir, "dist-workers", "run-scheduled-pipeline.cjs");
  }

  isEnabled(): boolean {
    try {
      if (!fs.existsSync(this.configPath)) return true;
      const parsed = JSON.parse(
        fs.readFileSync(this.configPath, "utf-8")
      ) as Partial<TraySchedulerConfig>;
      return parsed.enabled !== false;
    } catch {
      return true;
    }
  }

  setEnabled(enabled: boolean): void {
    fs.mkdirSync(this.metaDir, { recursive: true });
    fs.writeFileSync(
      this.configPath,
      JSON.stringify({ enabled, updatedAt: new Date().toISOString() }, null, 2),
      "utf-8"
    );
    this.opts.onStateChange?.();
  }

  isRunning(): boolean {
    return this.running;
  }

  start(): void {
    this.stop();
    // Run an initial catch-up check 90s after desktop startup
    this.startupTimer = setTimeout(() => {
      if (this.isEnabled()) {
        this.runPipeline(false);
      }
    }, 90_000);

    // Check schedule every hour
    this.timer = setInterval(() => {
      if (this.isEnabled()) {
        this.runPipeline(false);
      }
    }, 60 * 60 * 1000);
  }

  stop(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  runPipeline(force = false): { started: boolean; error?: string } {
    if (this.running) {
      return { started: false, error: "Pipeline is already running." };
    }

    const compiled = this.compiledPipelinePath;
    if (!fs.existsSync(compiled)) {
      return { started: false, error: `Pipeline worker missing: ${compiled}` };
    }

    fs.mkdirSync(this.metaDir, { recursive: true });
    const outFd = fs.openSync(this.logPath, "a");
    const args = [compiled, ...(force ? ["--force"] : [])];

    this.running = true;
    this.opts.onStateChange?.();

    const child = spawn(process.execPath, args, {
      cwd: this.webDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        SHORTLISTED_PACKAGED: "electron",
        SHORTLISTED_RUNTIME_DIR: this.opts.runtimeRoot,
        SHORTLISTED_DATA_DIR: this.opts.dataDir,
      },
      stdio: ["ignore", outFd, outFd],
      windowsHide: true,
    });

    child.on("exit", () => {
      this.running = false;
      try {
        fs.closeSync(outFd);
      } catch {}
      this.opts.onStateChange?.();
    });

    child.on("error", () => {
      this.running = false;
      try {
        fs.closeSync(outFd);
      } catch {}
      this.opts.onStateChange?.();
    });

    return { started: true };
  }
}
