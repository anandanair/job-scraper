import fs from "fs";
import { execFile } from "child_process";
import { metaFileCandidates } from "./migrate";

/** Program name of a running process, or "" when it isn't running or can't be read. */
function readProcessName(pid: number): Promise<string> {
  const [cmd, args]: [string, string[]] =
    process.platform === "win32"
      ? ["tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]]
      : ["ps", ["-p", String(pid), "-o", "comm="]];
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 4000, windowsHide: true }, (err, stdout) =>
      resolve(err ? "" : String(stdout))
    );
  });
}

/**
 * Stops any cloudflared helper process spawned by Phone Access ("Anywhere mode")
 * so quitting or updating Shortlisted never leaves a tunnel running or locks cloudflared.exe.
 * The saved PID may since belong to another program, so its name is checked first.
 * Mirrors cleanupStaleCloudflared in web/src/lib/phone-access/cloudflared.ts.
 */
export async function stopCloudflaredIfRunning(dataDir: string, timeoutMs = 3000): Promise<void> {
  const candidates = metaFileCandidates(dataDir, "cloudflared.pid");
  for (const pidFile of candidates) {
    let pid = 0;
    try {
      if (!fs.existsSync(pidFile)) continue;
      pid = Number(fs.readFileSync(pidFile, "utf8").trim());
    } catch {
      continue;
    }
    if (!Number.isInteger(pid) || pid <= 0 || !/cloudflared/i.test(await readProcessName(pid))) {
      try {
        fs.rmSync(pidFile, { force: true });
      } catch {
        // non-fatal
      }
      continue;
    }
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Already exited.
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        process.kill(pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 100));
      } catch {
        break;
      }
    }
    try {
      fs.rmSync(pidFile, { force: true });
    } catch {
      // non-fatal
    }
  }
}
