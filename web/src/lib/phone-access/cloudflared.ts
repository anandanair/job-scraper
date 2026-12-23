import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import { spawn, execFile, type ChildProcess } from "child_process";
import { getMetaDir } from "@/lib/meta-dir";
import type { TunnelPhase, TunnelState } from "./types";

const RELEASES_API_URL = "https://api.github.com/repos/cloudflare/cloudflared/releases/latest";
const TRY_CLOUDFLARE_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const REGISTERED_CONN_RE = /registered tunnel connection/i;
const START_TIMEOUT_MS = 30_000;
const PROBE_MAX_WAIT_MS = 90_000;
const PROBE_INTERVAL_MS = 2_000;
const EDGE_SETTLE_MS = 3_000;
const PID_FILE_NAME = "cloudflared.pid";

export interface CloudflaredAssetSpec {
  assetName: string;
  archive: "none" | "tgz";
  binaryName: string;
}

/** Maps Node platform + arch to the official cloudflare/cloudflared GitHub Release asset. */
export function resolveCloudflaredAsset(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): CloudflaredAssetSpec | null {
  if (platform === "win32" && arch === "x64") {
    return {
      assetName: "cloudflared-windows-amd64.exe",
      archive: "none",
      binaryName: "cloudflared.exe",
    };
  }
  if (platform === "darwin" && arch === "arm64") {
    return {
      assetName: "cloudflared-darwin-arm64.tgz",
      archive: "tgz",
      binaryName: "cloudflared",
    };
  }
  if (platform === "darwin" && arch === "x64") {
    return {
      assetName: "cloudflared-darwin-amd64.tgz",
      archive: "tgz",
      binaryName: "cloudflared",
    };
  }
  if (platform === "linux" && arch === "x64") {
    return {
      assetName: "cloudflared-linux-amd64",
      archive: "none",
      binaryName: "cloudflared",
    };
  }
  if (platform === "linux" && arch === "arm64") {
    return {
      assetName: "cloudflared-linux-arm64",
      archive: "none",
      binaryName: "cloudflared",
    };
  }
  return null;
}

export function getCloudflaredBinPath(metaDir: string = getMetaDir()): string {
  const spec = resolveCloudflaredAsset();
  const fileName = spec?.binaryName ?? (process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
  return path.join(/*turbopackIgnore: true*/ metaDir, "bin", fileName);
}

function getPidFilePath(metaDir: string = getMetaDir()): string {
  return path.join(/*turbopackIgnore: true*/ metaDir, PID_FILE_NAME);
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  digest?: string | null;
  size?: number;
}

interface GitHubRelease {
  tag_name?: string;
  body?: string | null;
  assets?: GitHubReleaseAsset[];
}

/**
 * Extracts the official SHA-256 hex digest for `assetName` from GitHub's release asset `digest`
 * field or from the release notes body. Returns null when no checksum can be verified.
 */
export function extractExpectedSha256(
  asset: GitHubReleaseAsset,
  releaseBody: string | null | undefined,
  assetName: string
): string | null {
  if (typeof asset.digest === "string") {
    const m = asset.digest.trim().match(/^sha256:([a-f0-9]{64})$/i);
    if (m) return m[1].toLowerCase();
  }
  if (typeof releaseBody === "string" && releaseBody.trim()) {
    const escaped = assetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const lineRe = new RegExp(`${escaped}[^\\n\\r]{0,80}?([a-f0-9]{64})`, "i");
    const m = releaseBody.match(lineRe);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/** Parses a `trycloudflare.com` HTTPS URL from cloudflared stderr output. */
export function extractTryCloudflareUrl(line: string): string | null {
  const m = line.match(TRY_CLOUDFLARE_URL_RE);
  return m ? m[0].replace(/\/$/, "") : null;
}

/** True when cloudflared logs that its tunnel connection is registered with Cloudflare's edge. */
export function isTunnelConnectionRegistered(line: string): boolean {
  return REGISTERED_CONN_RE.test(line);
}

async function queryDohA(url: string): Promise<boolean | null> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/dns-json" },
      signal: controller.signal,
    }).finally(() => clearTimeout(t));
    if (!res.ok) return null;
    const data = (await res.json()) as { Status?: number; Answer?: unknown[] };
    if (data.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0) {
      return true;
    }
    return false;
  } catch {
    return null;
  }
}

/**
 * Checks public DNS (Cloudflare DoH + Google DoH) so we know a new trycloudflare subdomain
 * has actually been published globally before advertising the QR code.
 */
async function isPublicDnsReady(hostname: string): Promise<boolean | null> {
  const encoded = encodeURIComponent(hostname);
  const [cf, google] = await Promise.all([
    queryDohA(`https://cloudflare-dns.com/dns-query?name=${encoded}&type=A`),
    queryDohA(`https://dns.google/resolve?name=${encoded}&type=A`),
  ]);
  // If either resolver explicitly says NXDOMAIN / no record yet, keep waiting.
  if (cf === false || google === false) return false;
  // If at least one resolver confirmed the record and none said false, it's ready.
  if (cf === true || google === true) return true;
  // Both DoH endpoints unreachable on this network — fail soft to direct HTTP probe.
  return null;
}

/**
 * Probes the freshly created quick tunnel until Cloudflare DNS + edge routing answer.
 * Prevents the user's phone from hitting an early DNS error and caching it negatively.
 */
async function waitForTunnelReachable(
  tunnelUrl: string,
  isStillActive: () => boolean,
  onStatus?: (message: string) => void
): Promise<boolean> {
  const deadline = Date.now() + PROBE_MAX_WAIT_MS;
  const probeUrl = `${tunnelUrl}/__shortlisted_pair/status`;
  let hostname = "";
  try {
    hostname = new URL(tunnelUrl).hostname;
  } catch {
    hostname = "";
  }
  let publicDnsConfirmed = !hostname;

  while (Date.now() < deadline && isStillActive()) {
    if (!publicDnsConfirmed) {
      const dnsState = await isPublicDnsReady(hostname);
      if (dnsState === true || dnsState === null) {
        publicDnsConfirmed = true;
      } else {
        onStatus?.("Waiting for your new link to go live worldwide (usually 10–30s)...");
        if (!isStillActive()) return false;
        await new Promise((r) => setTimeout(r, PROBE_INTERVAL_MS));
        continue;
      }
    }

    try {
      onStatus?.("Checking that your link responds...");
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(probeUrl, {
        cache: "no-store",
        signal: controller.signal,
      }).finally(() => clearTimeout(t));
      // Any HTTP response from our gateway (200 {"status":"expired"}) proves DNS + edge work.
      if (res.status >= 200 && res.status < 500) {
        onStatus?.("Almost ready — finishing setup...");
        await new Promise((r) => setTimeout(r, EDGE_SETTLE_MS));
        return true;
      }
    } catch {
      onStatus?.("Still warming up your temporary link...");
    }
    if (!isStillActive()) return false;
    await new Promise((r) => setTimeout(r, PROBE_INTERVAL_MS));
  }
  return false;
}

function verifyFileSha256(filePath: string, expectedHex: string): boolean {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(/*turbopackIgnore: true*/ filePath));
  const actual = hash.digest("hex").toLowerCase();
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expectedHex.toLowerCase(), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function extractTgzBinaryAsync(
  tgzPath: string,
  targetDir: string,
  binaryName: string
): Promise<{ extractDir: string; binaryPath: string }> {
  const extractDir = path.join(/*turbopackIgnore: true*/ targetDir, `.extract-${Date.now()}`);
  fs.mkdirSync(/*turbopackIgnore: true*/ extractDir, { recursive: true });
  await new Promise<void>((resolve, reject) => {
    execFile("tar", ["-xzf", tgzPath, "-C", extractDir], (err) => {
      if (err) reject(new Error(`Couldn't unpack cloudflared archive: ${err.message}`));
      else resolve();
    });
  });
  const binaryPath = path.join(/*turbopackIgnore: true*/ extractDir, binaryName);
  if (!fs.existsSync(/*turbopackIgnore: true*/ binaryPath)) {
    fs.rmSync(/*turbopackIgnore: true*/ extractDir, { recursive: true, force: true });
    throw new Error(`Expected "${binaryName}" inside the cloudflared archive.`);
  }
  return { extractDir, binaryPath };
}

function killPidBestEffort(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Already exited or inaccessible.
  }
}

/** Program name of a running process, or "" when it isn't running or can't be read. */
function readProcessName(pid: number): Promise<string> {
  const [cmd, args] =
    process.platform === "win32"
      ? ["tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]]
      : ["ps", ["-p", String(pid), "-o", "comm="]];
  return new Promise((resolve) => {
    execFile(/*turbopackIgnore: true*/ cmd as string, args as string[], { timeout: 4000, windowsHide: true }, (err, stdout) =>
      resolve(err ? "" : String(stdout))
    );
  });
}

/**
 * Stops a tunnel left behind by an unclean exit. The saved PID may since have been given to
 * another program, so it is only stopped when it really is cloudflared.
 */
export async function cleanupStaleCloudflared(metaDir: string = getMetaDir()): Promise<void> {
  const pidPath = getPidFilePath(metaDir);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ pidPath)) return;
    const pid = Number(fs.readFileSync(/*turbopackIgnore: true*/ pidPath, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0 && /cloudflared/i.test(await readProcessName(pid))) {
      killPidBestEffort(pid);
    }
    fs.rmSync(/*turbopackIgnore: true*/ pidPath, { force: true });
  } catch {
    // non-fatal
  }
}

function writePidFile(pid: number | undefined, metaDir: string = getMetaDir()): void {
  if (!pid) return;
  try {
    fs.mkdirSync(/*turbopackIgnore: true*/ metaDir, { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ getPidFilePath(metaDir), String(pid), "utf8");
  } catch {
    // non-fatal
  }
}

function removePidFile(metaDir: string = getMetaDir()): void {
  try {
    fs.rmSync(/*turbopackIgnore: true*/ getPidFilePath(metaDir), { force: true });
  } catch {
    // non-fatal
  }
}

export class CloudflaredManager {
  private child: ChildProcess | null = null;
  private phase: TunnelPhase = "off";
  private url: string | null = null;
  private progress: number | null = null;
  private message: string | null = null;
  private error: string | null = null;
  private reachable = false;
  private startingPromise: Promise<TunnelState> | null = null;
  private shutdownRegistered = false;
  /** Aborted by stop(), so a start that is still downloading or connecting gives up. */
  private startAbort: AbortController | null = null;

  getState(): TunnelState {
    const binPath = getCloudflaredBinPath();
    const installed = fs.existsSync(/*turbopackIgnore: true*/ binPath);
    return {
      phase: this.phase,
      url: this.url,
      progress: this.progress,
      message: this.message,
      error: this.error,
      reachable: this.phase === "ready" ? this.reachable : undefined,
      binaryInstalled: installed,
      binaryPath: installed ? binPath : null,
    };
  }

  getUrl(): string | null {
    return this.phase === "ready" ? this.url : null;
  }

  private registerShutdown(): void {
    if (this.shutdownRegistered) return;
    this.shutdownRegistered = true;
    const stop = () => {
      void this.stop();
    };
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  }

  private setState(patch: Partial<TunnelState>): void {
    if (patch.phase !== undefined) this.phase = patch.phase;
    if (patch.url !== undefined) this.url = patch.url;
    if (patch.progress !== undefined) this.progress = patch.progress;
    if (patch.message !== undefined) this.message = patch.message;
    if (patch.error !== undefined) this.error = patch.error;
    if (patch.reachable !== undefined) this.reachable = patch.reachable;
  }

  private async ensureBinary(signal: AbortSignal): Promise<string> {
    const binPath = getCloudflaredBinPath();
    if (fs.existsSync(/*turbopackIgnore: true*/ binPath)) {
      return binPath;
    }

    const spec = resolveCloudflaredAsset();
    if (!spec) {
      throw new Error(
        `Anywhere mode isn't available automatically on ${process.platform} (${process.arch}).`
      );
    }

    this.setState({
      phase: "downloading",
      progress: 0,
      message: "Downloading helper for Anywhere mode...",
      error: null,
      url: null,
    });

    const releaseRes = await fetch(RELEASES_API_URL, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Shortlisted-App",
      },
      cache: "no-store",
      signal,
    });
    if (!releaseRes.ok) {
      throw new Error("Couldn't reach GitHub to download the helper. Check your internet and try again.");
    }
    const release = (await releaseRes.json()) as GitHubRelease;
    const asset = release.assets?.find((a) => a.name === spec.assetName);
    if (!asset?.browser_download_url) {
      throw new Error(`Couldn't find the ${spec.assetName} download in the latest cloudflared release.`);
    }

    const expectedSha = extractExpectedSha256(asset, release.body, spec.assetName);
    if (!expectedSha) {
      throw new Error("Couldn't verify the helper download checksum. Stopped for safety.");
    }

    const binDir = path.dirname(binPath);
    fs.mkdirSync(/*turbopackIgnore: true*/ binDir, { recursive: true });
    const tmpDownload = path.join(/*turbopackIgnore: true*/ binDir, `${spec.assetName}.${Date.now()}.tmp`);

    try {
      const dlRes = await fetch(asset.browser_download_url, {
        headers: { "User-Agent": "Shortlisted-App" },
        cache: "no-store",
        signal,
      });
      if (!dlRes.ok || !dlRes.body) {
        throw new Error(`Download failed (${dlRes.status}). Check your connection and try again.`);
      }

      const totalBytes = Number(dlRes.headers.get("content-length") || asset.size || 0);
      let received = 0;
      const countProgress = new Transform({
        transform: (chunk: Buffer, _encoding, done) => {
          received += chunk.byteLength;
          if (totalBytes > 0 && !signal.aborted) {
            this.setState({ progress: Math.min(99, Math.round((received / totalBytes) * 100)) });
          }
          done(null, chunk);
        },
      });
      await pipeline(
        Readable.fromWeb(dlRes.body as Parameters<typeof Readable.fromWeb>[0]),
        countProgress,
        fs.createWriteStream(/*turbopackIgnore: true*/ tmpDownload),
        { signal }
      );

      signal.throwIfAborted();
      this.setState({ progress: 100, message: "Verifying download..." });
      if (!verifyFileSha256(tmpDownload, expectedSha)) {
        throw new Error("Helper checksum did not match Cloudflare's release. Deleted for safety.");
      }

      if (spec.archive === "tgz") {
        const { extractDir, binaryPath: extractedBin } = await extractTgzBinaryAsync(
          tmpDownload,
          binDir,
          spec.binaryName
        );
        try {
          fs.chmodSync(/*turbopackIgnore: true*/ extractedBin, 0o755);
          fs.renameSync(/*turbopackIgnore: true*/ extractedBin, binPath);
        } finally {
          fs.rmSync(/*turbopackIgnore: true*/ extractDir, { recursive: true, force: true });
        }
      } else {
        if (process.platform !== "win32") {
          fs.chmodSync(/*turbopackIgnore: true*/ tmpDownload, 0o755);
        }
        fs.renameSync(/*turbopackIgnore: true*/ tmpDownload, binPath);
      }

      return binPath;
    } finally {
      try {
        fs.rmSync(/*turbopackIgnore: true*/ tmpDownload, { force: true });
      } catch {
        // already moved or gone
      }
    }
  }

  async start(tunnelPort: number): Promise<TunnelState> {
    this.registerShutdown();
    if (this.phase === "ready" && this.child && this.url) {
      return this.getState();
    }
    if (this.startingPromise) {
      return this.startingPromise;
    }

    const abort = new AbortController();
    this.startAbort = abort;
    const { signal } = abort;
    this.setState({ phase: "starting", progress: null, message: "Preparing...", error: null, url: null });

    const work = (async () => {
      try {
        await cleanupStaleCloudflared();
        signal.throwIfAborted();
        const binPath = await this.ensureBinary(signal);
        signal.throwIfAborted();

        this.setState({
          phase: "starting",
          progress: null,
          message: "Opening secure temporary link...",
          error: null,
          url: null,
        });

        const child = spawn(
          binPath,
          ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${tunnelPort}`],
          {
            stdio: ["ignore", "pipe", "pipe"],
            windowsHide: true,
          }
        );
        this.child = child;
        writePidFile(child.pid);

        const url = await new Promise<string>((resolve, reject) => {
          let settled = false;
          let foundUrl: string | null = null;
          let registered = false;
          let recentOutput = "";
          let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              if (fallbackTimer) clearTimeout(fallbackTimer);
              if (foundUrl) {
                resolve(foundUrl);
              } else {
                reject(new Error("Timed out waiting for a temporary link. Check your network and try again."));
              }
            }
          }, START_TIMEOUT_MS);

          const finish = (err?: Error, resolvedUrl?: string) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (fallbackTimer) clearTimeout(fallbackTimer);
            if (err) reject(err);
            else if (resolvedUrl) resolve(resolvedUrl);
          };

          const inspect = (chunk: Buffer) => {
            const text = chunk.toString("utf8");
            recentOutput = (recentOutput + text).slice(-2000);
            if (!foundUrl) {
              const parsed = extractTryCloudflareUrl(text);
              if (parsed) {
                foundUrl = parsed;
                // Wait up to 8s for "Registered tunnel connection" before probing anyway.
                if (!registered && !fallbackTimer) {
                  fallbackTimer = setTimeout(() => {
                    if (foundUrl) finish(undefined, foundUrl);
                  }, 8_000);
                }
              }
            }
            if (!registered && isTunnelConnectionRegistered(text)) {
              registered = true;
            }
            if (foundUrl && registered) {
              finish(undefined, foundUrl);
            }
          };

          child.stderr?.on("data", inspect);
          child.stdout?.on("data", inspect);

          child.once("error", (err) => {
            finish(new Error(`Couldn't start helper: ${err.message}`));
          });

          child.once("exit", (code) => {
            if (!settled) {
              const tail = recentOutput.trim().split(/\r?\n/).slice(-1)[0] || "";
              finish(
                new Error(
                  tail
                    ? `Helper exited early: ${tail}`
                    : `Helper exited early (code ${code ?? "unknown"}).`
                )
              );
            } else if (this.child === child) {
              // Unexpected exit after starting.
              this.child = null;
              removePidFile();
              this.setState({
                phase: "error",
                url: null,
                message: null,
                error: "The Anywhere link stopped unexpectedly. Turn it on again to reconnect.",
              });
            }
          });
        });

        // Probe the tunnel URL before advertising it so the user's phone doesn't hit an early
        // DNS failure and cache it negatively for minutes.
        this.setState({
          phase: "verifying",
          url,
          progress: null,
          reachable: false,
          message: "Waiting for your new link to go live worldwide (usually 10–30s)...",
          error: null,
        });
        const reachable = await waitForTunnelReachable(
          url,
          () => this.child === child,
          (msg) => this.setState({ message: msg })
        );
        if (this.child !== child) {
          // User turned it off or process exited while probing.
          return this.getState();
        }

        this.setState({
          phase: "ready",
          url,
          progress: null,
          reachable,
          message: reachable
            ? "Ready"
            : "Still warming up — click Check again in a moment before scanning.",
          error: null,
        });
        return this.getState();
      } catch (err) {
        // Turned off meanwhile: stop() already cleaned up, and a newer start may be running.
        if (signal.aborted) return this.getState();
        await this.stopProcessOnly();
        const message =
          err instanceof Error ? err.message : "Couldn't start Anywhere mode.";
        this.setState({
          phase: "error",
          url: null,
          progress: null,
          message: null,
          error: message,
        });
        return this.getState();
      } finally {
        if (this.startAbort === abort) this.startingPromise = null;
      }
    })();

    this.startingPromise = work;
    return work;
  }

  private async stopProcessOnly(): Promise<void> {
    const proc = this.child;
    this.child = null;
    if (proc && proc.exitCode === null && !proc.killed) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            // ignore
          }
          resolve();
        }, 3000);
        proc.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        try {
          proc.kill("SIGTERM");
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }
    removePidFile();
  }

  async recheck(): Promise<TunnelState> {
    if (!this.child || !this.url) return this.getState();
    const activeChild = this.child;
    const currentUrl = this.url;
    this.setState({
      phase: "verifying",
      reachable: false,
      message: "Checking that your link is reachable...",
      error: null,
    });
    const reachable = await waitForTunnelReachable(
      currentUrl,
      () => this.child === activeChild,
      (msg) => this.setState({ message: msg })
    );
    if (this.child !== activeChild) return this.getState();
    this.setState({
      phase: "ready",
      reachable,
      message: reachable
        ? "Ready"
        : "Still warming up — wait another 30 seconds and check again.",
    });
    return this.getState();
  }

  async stop(): Promise<TunnelState> {
    this.startAbort?.abort();
    this.startAbort = null;
    this.startingPromise = null;
    await this.stopProcessOnly();
    this.setState({
      phase: "off",
      url: null,
      progress: null,
      message: null,
      error: null,
      reachable: false,
    });
    return this.getState();
  }
}

const MANAGER_KEY = Symbol.for("shortlisted.phoneAccess.cloudflaredManager");
type GlobalWithCloudflared = typeof globalThis & { [MANAGER_KEY]?: CloudflaredManager };

export function getCloudflaredManager(): CloudflaredManager {
  const g = globalThis as GlobalWithCloudflared;
  if (!g[MANAGER_KEY]) {
    g[MANAGER_KEY] = new CloudflaredManager();
  }
  return g[MANAGER_KEY];
}
