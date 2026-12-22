import fs from "fs";
import path from "path";
import { getPackagedMode, getWebDir } from "@/lib/paths";
import { shouldUseCompiledWorker } from "./compiled-worker";

export interface WorkerCommand {
  /** Executable: always the current Node (or Electron-as-Node) binary. */
  command: string;
  args: string[];
  cwd: string;
  /** Extra environment for the child (ELECTRON_RUN_AS_NODE under Electron). */
  env: Record<string, string>;
}

/**
 * Resolves how to run a worker script (`scripts/<name>.ts`): the compiled
 * `dist-workers/<name>.cjs` in packaged builds (or when it's newer than the code), otherwise tsx
 * from node_modules. Returns null when neither exists.
 */
export function resolveWorkerCommand(name: string, webDir: string = getWebDir()): WorkerCommand | null {
  const env: Record<string, string> =
    getPackagedMode() === "electron" || process.env.ELECTRON_RUN_AS_NODE === "1"
      ? { ELECTRON_RUN_AS_NODE: "1" }
      : {};

  const compiled = path.join(webDir, "dist-workers", `${name}.cjs`);
  const script = path.join(webDir, "scripts", `${name}.ts`);
  const tsxCli = path.join(webDir, "node_modules", "tsx", "dist", "cli.mjs");
  const canRunSource = fs.existsSync(/*turbopackIgnore: true*/ script) && fs.existsSync(/*turbopackIgnore: true*/ tsxCli);
  if (shouldUseCompiledWorker(compiled, webDir, canRunSource)) {
    return { command: process.execPath, args: [compiled], cwd: webDir, env };
  }

  if (canRunSource) {
    return { command: process.execPath, args: [tsxCli, script], cwd: webDir, env };
  }
  return null;
}
