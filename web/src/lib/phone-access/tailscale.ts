import fs from "fs";
import { execFile } from "child_process";
import { normalizeTailscaleHost } from "./policy";
import type { TailscaleStatus } from "./types";

type TailscaleDetection = Pick<TailscaleStatus, "installed" | "running" | "dnsName" | "error">;

const CACHE_TTL_MS = 30_000;

function candidateBinaries(): string[] {
  if (process.platform === "win32") {
    return [
      "tailscale",
      "C:\\Program Files\\Tailscale\\tailscale.exe",
      "C:\\Program Files (x86)\\Tailscale\\tailscale.exe",
    ];
  }
  if (process.platform === "darwin") {
    return [
      "tailscale",
      "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
      "/opt/homebrew/bin/tailscale",
      "/usr/local/bin/tailscale",
    ];
  }
  return ["tailscale", "/usr/bin/tailscale", "/usr/local/bin/tailscale"];
}

function resolveTailscaleBinary(): string {
  for (const bin of candidateBinaries()) {
    if (bin === "tailscale") continue;
    if (fs.existsSync(/*turbopackIgnore: true*/ bin)) return bin;
  }
  return "tailscale";
}

function runStatusJson(bin: string): Promise<{ ok: true; stdout: string } | { ok: false; code?: string; message: string }> {
  return new Promise((resolve) => {
    execFile(bin, ["status", "--json"], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err) {
        const nodeErr = err as NodeJS.ErrnoException;
        resolve({ ok: false, code: nodeErr.code, message: err.message });
        return;
      }
      resolve({ ok: true, stdout: String(stdout || "") });
    });
  });
}

async function detect(): Promise<TailscaleDetection> {
  const res = await runStatusJson(resolveTailscaleBinary());
  if (!res.ok) {
    if (res.code === "ENOENT") {
      return { installed: false, running: false, dnsName: null, error: null };
    }
    return {
      installed: true,
      running: false,
      dnsName: null,
      error: "Tailscale is installed, but isn't signed in or running right now.",
    };
  }
  try {
    const parsed = JSON.parse(res.stdout) as {
      BackendState?: string;
      Self?: { DNSName?: string };
    };
    const running = parsed.BackendState === "Running";
    return {
      installed: true,
      running,
      dnsName: normalizeTailscaleHost(parsed.Self?.DNSName),
      error: running ? null : "Tailscale is installed, but isn't connected right now.",
    };
  } catch {
    return { installed: true, running: false, dnsName: null, error: null };
  }
}

const CACHE_KEY = Symbol.for("shortlisted.phoneAccess.tailscaleDetection");
type GlobalWithDetection = typeof globalThis & {
  [CACHE_KEY]?: { at: number; result: Promise<TailscaleDetection> };
};

/**
 * Read-only detection of Tailscale on this computer. Never runs privileged commands or modifies
 * Tailscale configuration. Cached for 30 s because Settings polls it and each check starts a process.
 */
export function detectTailscale(now = Date.now()): Promise<TailscaleDetection> {
  const g = globalThis as GlobalWithDetection;
  const cached = g[CACHE_KEY];
  if (cached && now - cached.at < CACHE_TTL_MS) return cached.result;
  const result = detect();
  g[CACHE_KEY] = { at: now, result };
  return result;
}
