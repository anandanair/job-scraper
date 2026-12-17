#!/usr/bin/env node
/**
 * JobTrack Portable Launcher (Phase 1)
 *
 * Starts the prebuilt Next.js standalone server using the bundled Node.js
 * runtime, finds a free localhost port (preferring 3000), waits for health,
 * and opens the user's default browser.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const portableRoot = path.resolve(__dirname, "..");
const appRoot = fs.existsSync(path.join(portableRoot, "app", "web", "server.js"))
  ? path.join(portableRoot, "app")
  : portableRoot;
const webRoot = path.join(appRoot, "web");
const serverEntry = path.join(webRoot, "server.js");

function getDefaultDataDir() {
  if (process.env.JOBTRACK_DATA_DIR?.trim()) {
    return path.resolve(process.env.JOBTRACK_DATA_DIR);
  }
  if (process.platform === "win32") {
    return path.join(
      process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"),
      "JobTrack"
    );
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "JobTrack");
  }
  return path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
    "jobtrack"
  );
}

function checkHealth(port, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const req = http.get(
      `http://127.0.0.1:${port}/api/system/health`,
      { timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function pickPort(preferredStart = 3000, maxAttempts = 50) {
  for (let p = preferredStart; p < preferredStart + maxAttempts; p++) {
    if (await checkHealth(p, 800)) {
      return { port: p, alreadyRunning: true };
    }
    if (await isPortAvailable(p)) {
      return { port: p, alreadyRunning: false };
    }
  }
  throw new Error("Could not find an available localhost port.");
}

function openBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", "", url], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function waitAndOpen(port, targetUrl) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 1200)) {
      openBrowser(targetUrl);
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  openBrowser(targetUrl);
}

async function main() {
  if (!fs.existsSync(serverEntry)) {
    console.error(`[JobTrack] Standalone server not found at: ${serverEntry}`);
    process.exit(1);
  }

  const dataDir = getDefaultDataDir();
  const metaDir = path.join(dataDir, ".jobtrack");
  fs.mkdirSync(metaDir, { recursive: true });

  const { port, alreadyRunning } = await pickPort(
    Number(process.env.PORT || 3000) || 3000
  );

  const envFile = path.join(dataDir, ".env.local");
  const baseUrl = `http://127.0.0.1:${port}`;
  const startUrl = fs.existsSync(envFile) ? baseUrl : `${baseUrl}/setup`;

  if (alreadyRunning) {
    console.log(`[JobTrack] Already running at ${baseUrl}. Opening browser...`);
    openBrowser(startUrl);
    return;
  }

  console.log("============================================================");
  console.log("                    JobTrack (Portable)                     ");
  console.log("============================================================");
  console.log(`[*] Starting JobTrack on ${baseUrl}...`);
  console.log(`[*] App Data: ${dataDir}`);
  console.log("[*] Close this window or press Ctrl+C to stop JobTrack.\n");

  const nodeExe = process.execPath;
  const serverEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    JOBTRACK_PACKAGED: "portable",
    JOBTRACK_RUNTIME_DIR: appRoot,
    JOBTRACK_DATA_DIR: dataDir,
  };

  waitAndOpen(port, startUrl).catch(() => {});

  const child = spawn(nodeExe, [serverEntry], {
    cwd: webRoot,
    env: serverEnv,
    stdio: "inherit",
    windowsHide: false,
  });

  const forwardSignal = (sig) => {
    try {
      child.kill(sig);
    } catch {}
  };
  process.on("SIGINT", () => forwardSignal("SIGINT"));
  process.on("SIGTERM", () => forwardSignal("SIGTERM"));

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error("[JobTrack] Launch failed:", err?.message || err);
  process.exit(1);
});
