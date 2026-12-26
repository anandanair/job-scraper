import http from "http";
import type { IncomingMessage, ServerResponse } from "http";
import type { Duplex } from "stream";
import {
  DEVICE_SESSION_TTL_MS,
  loadPhoneAccessConfig,
  authenticateDeviceToken,
  DEFAULT_LAN_PORT,
  TAILSCALE_GATEWAY_PORT,
} from "./store";
import {
  consumeClaimStatus,
  claimPairCode,
  hasActiveClaim,
} from "./pairing";
import {
  isPhoneRouteBlocked,
  isPrivateLanIp,
  normalizeIp,
  PHONE_BLOCKED_MESSAGE,
} from "./policy";
import {
  getGatewaySecret,
  PAIR_CLAIM_COOKIE_NAME,
  PHONE_COOKIE_NAME,
  PHONE_DEVICE_HEADER,
  PHONE_GATEWAY_HEADER,
} from "./secret";
import {
  renderPairingPage,
  renderUnauthorizedPage,
} from "./pages";
import { PHONE_MARKER_COOKIE } from "./marker";
import { listLanInterfaces, pickLanIp } from "./network";
import type { PhoneConnectionMode } from "./types";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
]);

/**
 * App name and icons only. Browsers fetch these without cookies when adding the app to the home
 * screen, so they are served before pairing.
 */
const PUBLIC_ASSETS = new Set([
  "/manifest.json",
  "/favicon.ico",
  "/icon1.png",
  "/apple-icon.png",
  "/web-app-manifest-192x192.png",
  "/web-app-manifest-512x512.png",
]);

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sendHtml(res: ServerResponse, status: number, html: string, extraHeaders?: http.OutgoingHttpHeaders): void {
  const body = Buffer.from(html, "utf8");
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": body.byteLength,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    ...extraHeaders,
  });
  res.end(body);
}

function sendJson(res: ServerResponse, status: number, data: unknown, extraHeaders?: http.OutgoingHttpHeaders): void {
  const body = Buffer.from(JSON.stringify(data), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.byteLength,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(body);
}

function buildCookie(
  name: string,
  value: string,
  opts: { maxAgeSeconds: number; secure: boolean; httpOnly?: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    ...(opts.httpOnly === false ? [] : ["HttpOnly"]),
    "SameSite=Lax",
    `Max-Age=${opts.maxAgeSeconds}`,
  ];
  if (opts.secure) parts.push("Secure");
  return parts.join("; ");
}

/** A paired phone's login cookie plus the readable marker the page uses (see marker.ts). */
function buildDeviceCookies(token: string, secure: boolean): string[] {
  const maxAgeSeconds = Math.floor(DEVICE_SESSION_TTL_MS / 1000);
  return [
    buildCookie(PHONE_COOKIE_NAME, token, { maxAgeSeconds, secure }),
    buildCookie(PHONE_MARKER_COOKIE, "1", { maxAgeSeconds, secure, httpOnly: false }),
  ];
}

/**
 * Safely decodes and normalizes pathname so encoded/traversal paths like
 * `/api/data%2frestore` or `/api/jobs/../data/restore` cannot bypass blocklist checks.
 */
export function resolveNormalizedPathname(rawUrl: string): string {
  const withoutQuery = (rawUrl || "/").split("?")[0].split("#")[0] || "/";
  let parsedPath = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  try {
    parsedPath = decodeURIComponent(parsedPath);
  } catch {
    // Keep raw pathname if malformed percent-encoding.
  }
  // Collapse multiple slashes.
  parsedPath = parsedPath.replace(/\/{2,}/g, "/");
  // Resolve "." and ".." segments.
  const segments: string[] = [];
  for (const seg of parsedPath.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") segments.pop();
    else segments.push(seg);
  }
  return "/" + segments.join("/");
}

function isSameOriginCsrfSafe(req: IncomingMessage): boolean {
  const secFetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const origin = req.headers.origin;
  if (!origin) return true;
  if (origin === "null") {
    const method = (req.method || "GET").toUpperCase();
    return method === "GET" || method === "HEAD" || method === "OPTIONS";
  }
  const host = (req.headers.host || "").trim().toLowerCase();
  try {
    const originHost = new URL(origin).host.toLowerCase();
    return Boolean(host) && originHost === host;
  } catch {
    return false;
  }
}

function rewriteLoopbackLocation(location: string, nextPort: number): string {
  try {
    const u = new URL(location);
    const isLoopback =
      u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "::1" || u.hostname === "[::1]";
    if (isLoopback && (u.port === String(nextPort) || !u.port)) {
      return `${u.pathname}${u.search}${u.hash}`;
    }
  } catch {
    // Relative Location header: keep as-is.
  }
  return location;
}

function wantsHtml(req: IncomingMessage, pathname: string): boolean {
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/")) return false;
  const accept = String(req.headers.accept || "");
  return accept.includes("text/html");
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return normalizeIp(forwarded.split(",")[0]);
  }
  return normalizeIp(req.socket?.remoteAddress);
}

export interface GatewayRequestOptions {
  mode: PhoneConnectionMode;
  upstreamPort: number;
  upstreamHost?: string;
  metaDir?: string;
}

/** Handles one incoming request on either the LAN or Tunnel gateway listener. */
export function handleGatewayRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: GatewayRequestOptions
): void {
  const isLan = opts.mode === "wifi";
  const remoteIp = normalizeIp(req.socket?.remoteAddress);

  // 1. LAN listener refuses any non-private source IP.
  if (isLan && !isPrivateLanIp(remoteIp)) {
    sendJson(res, 403, { error: "Only local Wi-Fi devices may connect." });
    return;
  }

  const rawUrl = req.url || "/";
  const pathname = resolveNormalizedPathname(rawUrl);
  const method = (req.method || "GET").toUpperCase();
  // The Anywhere and Tailscale listeners are only ever reached through an HTTPS front end.
  const isSecure = !isLan;
  const cookies = parseCookies(req.headers.cookie);

  // 2. Self-contained pairing endpoints (never hit Next.js).
  if (pathname === "/__shortlisted_pair" && method === "GET") {
    sendHtml(res, 200, renderPairingPage());
    return;
  }

  if (pathname === "/__shortlisted_pair/claim" && method === "POST") {
    if (!isSameOriginCsrfSafe(req)) {
      sendJson(res, 403, { error: "Cross-site requests are not allowed." });
      return;
    }
    if (authenticateDeviceToken(cookies[PHONE_COOKIE_NAME], opts.metaDir)) {
      sendJson(res, 200, { status: "paired" });
      return;
    }
    if (hasActiveClaim(cookies[PAIR_CLAIM_COOKIE_NAME])) {
      sendJson(res, 200, { status: "pending" });
      return;
    }
    let code: string | null = null;
    const qIdx = rawUrl.indexOf("?");
    if (qIdx !== -1) {
      code = new URLSearchParams(rawUrl.slice(qIdx + 1)).get("code");
    }
    const clientIp = getClientIp(req);
    const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
    const claimed = claimPairCode(code, clientIp, ua);
    if (!claimed.ok) {
      sendJson(res, claimed.status, { error: claimed.reason });
      return;
    }
    const claimCookie = buildCookie(PAIR_CLAIM_COOKIE_NAME, claimed.claimToken, {
      maxAgeSeconds: 5 * 60,
      secure: isSecure,
    });
    sendJson(res, 200, { status: "pending" }, { "Set-Cookie": claimCookie });
    return;
  }

  if (pathname === "/__shortlisted_pair/status" && method === "GET") {
    const claimToken = cookies[PAIR_CLAIM_COOKIE_NAME];
    const status = consumeClaimStatus(claimToken);
    if (status.status === "approved") {
      const clearClaim = buildCookie(PAIR_CLAIM_COOKIE_NAME, "", {
        maxAgeSeconds: 0,
        secure: isSecure,
      });
      sendJson(res, 200, { status: "approved" }, {
        "Set-Cookie": [...buildDeviceCookies(status.deviceToken, isSecure), clearClaim],
      });
      return;
    }
    sendJson(res, 200, { status: status.status });
    return;
  }

  if (PUBLIC_ASSETS.has(pathname) && (method === "GET" || method === "HEAD")) {
    forwardToApp(req, res, { ...opts, path: pathname, method, isSecure, deviceId: null });
    return;
  }

  // 3. Authenticate device cookie (only paired, non-expired, non-revoked phones pass).
  const rawToken = cookies[PHONE_COOKIE_NAME];
  const device = authenticateDeviceToken(rawToken, opts.metaDir);
  if (!device) {
    if (wantsHtml(req, pathname)) {
      sendHtml(res, 401, renderUnauthorizedPage());
    } else {
      sendJson(res, 401, { error: "Not paired. Scan the QR code on your computer to connect." });
    }
    return;
  }

  // 4. CSRF check against the real external Host and Origin before forwarding.
  if (!isSameOriginCsrfSafe(req)) {
    sendJson(res, 403, { error: "Cross-site requests are not allowed." });
    return;
  }

  // 5. Block sensitive host routes (pairing, backups, DB move, keys, updates, shell triggers).
  if (isPhoneRouteBlocked(method, pathname)) {
    sendJson(res, 403, { error: PHONE_BLOCKED_MESSAGE, phoneBlocked: true });
    return;
  }

  // 6. Forward authorized request to loopback Next.js server. Pages and API calls also renew the
  //    phone's cookie, so it lasts 30 days from the last visit like the stored session does.
  const renewCookies =
    wantsHtml(req, pathname) || pathname.startsWith("/api/")
      ? buildDeviceCookies(rawToken, isSecure)
      : undefined;
  forwardToApp(req, res, {
    ...opts,
    path: rawUrl,
    method,
    isSecure,
    deviceId: device.id,
    setCookies: renewCookies,
  });
}

interface ForwardOptions extends GatewayRequestOptions {
  path: string;
  method: string;
  isSecure: boolean;
  /** Null for the public icons: forwarded without cookies or a phone identity. */
  deviceId: string | null;
  setCookies?: string[];
}

/** The request's headers as the app gets them: no spoofed identity, and the real one added. */
function headersForApp(
  req: IncomingMessage,
  opts: { upstreamHost: string; upstreamPort: number; deviceId: string | null; isSecure: boolean }
): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const lower = k.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    // Strip Origin (already verified against the real external Host) and any client-spoofed
    // internal headers before injecting the verified gateway headers.
    if (
      lower === "origin" ||
      lower === "host" ||
      (lower === "cookie" && !opts.deviceId) ||
      lower === PHONE_GATEWAY_HEADER ||
      lower === PHONE_DEVICE_HEADER
    ) {
      continue;
    }
    headers[lower] = v;
  }
  headers.host = `${opts.upstreamHost}:${opts.upstreamPort}`;
  if (opts.deviceId) {
    headers[PHONE_GATEWAY_HEADER] = getGatewaySecret();
    headers[PHONE_DEVICE_HEADER] = opts.deviceId;
  }
  if (req.headers.host) headers["x-forwarded-host"] = req.headers.host;
  headers["x-forwarded-proto"] = opts.isSecure ? "https" : "http";
  return headers;
}

function forwardToApp(req: IncomingMessage, res: ServerResponse, opts: ForwardOptions): void {
  const upstreamHost = opts.upstreamHost || "127.0.0.1";
  const headers = headersForApp(req, { ...opts, upstreamHost });

  const proxyReq = http.request(
    {
      hostname: upstreamHost,
      port: opts.upstreamPort,
      path: opts.path,
      method: opts.method,
      headers,
    },
    (proxyRes) => {
      const resHeaders: http.OutgoingHttpHeaders = {};
      for (const [k, v] of Object.entries(proxyRes.headers)) {
        const lower = k.toLowerCase();
        if (HOP_BY_HOP_HEADERS.has(lower)) continue;
        if (lower === "location" && typeof v === "string") {
          resHeaders[lower] = rewriteLoopbackLocation(v, opts.upstreamPort);
        } else {
          resHeaders[lower] = v;
        }
      }
      if (opts.setCookies) {
        resHeaders["set-cookie"] = [...(proxyRes.headers["set-cookie"] ?? []), ...opts.setCookies];
      }
      res.writeHead(proxyRes.statusCode ?? 502, resHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("error", () => {
    if (!res.headersSent) {
      sendJson(res, 502, { error: "Shortlisted on your computer isn't responding right now." });
    } else {
      res.end();
    }
  });

  req.on("aborted", () => proxyReq.destroy());
  res.on("close", () => {
    if (!res.writableEnded) proxyReq.destroy();
  });

  req.pipe(proxyReq);
}

/** Next's live updates while developing. Pages don't become clickable without them. */
const DEV_UPDATES_PATH = "/_next/hmr";
/** Sockets taken over from a listener, which its own close() would wait for. */
const upgradedSockets = new WeakMap<http.Server, Set<Duplex>>();

/** Passes a paired phone's live updates on to the dev server, and nothing else. */
export function handleGatewayUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, opts: GatewayRequestOptions): void {
  socket.on("error", () => socket.destroy());
  const device = authenticateDeviceToken(parseCookies(req.headers.cookie)[PHONE_COOKIE_NAME], opts.metaDir);
  const allowed =
    device &&
    (opts.mode !== "wifi" || isPrivateLanIp(normalizeIp(req.socket?.remoteAddress))) &&
    resolveNormalizedPathname(req.url || "/") === DEV_UPDATES_PATH &&
    isSameOriginCsrfSafe(req);
  if (!allowed) {
    socket.destroy();
    return;
  }
  const upstreamHost = opts.upstreamHost || "127.0.0.1";
  const headers = headersForApp(req, { ...opts, upstreamHost, deviceId: device.id, isSecure: opts.mode !== "wifi" });
  const proxyReq = http.request({
    hostname: upstreamHost,
    port: opts.upstreamPort,
    path: req.url,
    headers: { ...headers, connection: "Upgrade", upgrade: req.headers.upgrade },
  });
  proxyReq.on("upgrade", (res, upstream, upstreamHead) => {
    const lines = [`HTTP/1.1 ${res.statusCode} ${res.statusMessage}`];
    for (let i = 0; i < res.rawHeaders.length; i += 2) lines.push(`${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}`);
    socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (upstreamHead.length) socket.write(upstreamHead);
    if (head.length) upstream.write(head);
    upstream.on("error", () => socket.destroy());
    upstream.on("close", () => socket.destroy());
    socket.on("close", () => upstream.destroy());
    upstream.pipe(socket).pipe(upstream);
  });
  proxyReq.on("response", () => socket.destroy());
  proxyReq.on("error", () => socket.destroy());
  socket.on("close", () => proxyReq.destroy());
  proxyReq.end();
}

function createListener(options: () => GatewayRequestOptions): http.Server {
  const server = http.createServer((req, res) => handleGatewayRequest(req, res, options()));
  if (process.env.NODE_ENV === "development") {
    const sockets = new Set<Duplex>();
    upgradedSockets.set(server, sockets);
    server.on("upgrade", (req, socket, head) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      handleGatewayUpgrade(req, socket, head, options());
    });
  }
  return server;
}

// --- Singleton Manager -----------------------------------------------------------------------

function listenServer(
  server: http.Server,
  port: number,
  host: string
): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

function closeServer(server: http.Server | null): Promise<void> {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => {
    server.close(() => resolve());
    // Force-close idle keep-alive sockets so shutdown finishes immediately.
    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
    for (const socket of upgradedSockets.get(server) ?? []) socket.destroy();
  });
}

export class PhoneGatewayManager {
  private lanServer: http.Server | null = null;
  private lanPort: number | null = null;
  private lanError: string | null = null;

  private tunnelServer: http.Server | null = null;
  private tunnelPort: number | null = null;

  private tailscaleServer: http.Server | null = null;
  private tailscaleError: string | null = null;

  private appPort: number;
  private shutdownRegistered = false;

  constructor() {
    this.appPort = Number(process.env.PORT || 3000) || 3000;
  }

  getActiveAppPort(): number {
    return this.appPort;
  }

  /** Remembers the active loopback port Next.js is serving on (handles custom `next start -p`). */
  noteAppPortFromHost(hostHeader: string | null | undefined): void {
    if (!hostHeader) return;
    const trimmed = hostHeader.trim().toLowerCase();
    const match = trimmed.match(/^(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)$/);
    if (!match) return;
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
      this.appPort = parsed;
    }
  }

  private registerShutdown(): void {
    if (this.shutdownRegistered) return;
    this.shutdownRegistered = true;
    const cleanup = () => {
      void this.stopAll();
    };
    process.once("SIGTERM", cleanup);
    process.once("SIGINT", cleanup);
  }

  isLanRunning(): boolean {
    return Boolean(this.lanServer && this.lanPort !== null);
  }

  getLanPort(): number {
    return this.lanPort ?? loadPhoneAccessConfig().lanPort ?? DEFAULT_LAN_PORT;
  }

  getLanError(): string | null {
    return this.lanError;
  }

  getLanUrl(preferredIp?: string | null): string | null {
    if (!this.isLanRunning()) return null;
    const interfaces = listLanInterfaces();
    const ip = pickLanIp(interfaces, preferredIp ?? loadPhoneAccessConfig().preferredIp);
    if (!ip) return null;
    return `http://${ip}:${this.lanPort}`;
  }

  async startLan(preferredPort?: number): Promise<{ port: number; url: string | null }> {
    this.registerShutdown();
    const config = loadPhoneAccessConfig();
    const basePort = preferredPort ?? config.lanPort ?? DEFAULT_LAN_PORT;

    if (this.lanServer && this.lanPort === basePort) {
      return { port: this.lanPort, url: this.getLanUrl() };
    }
    await this.stopLan();

    let lastErr: unknown = null;
    for (let p = basePort; p < basePort + 20 && p <= 65535; p++) {
      // Never collide with Next.js itself.
      if (p === this.appPort) continue;
      const srv = createListener(() => ({ mode: "wifi", upstreamPort: this.appPort }));
      try {
        const boundPort = await listenServer(srv, p, "0.0.0.0");
        this.lanServer = srv;
        this.lanPort = boundPort;
        this.lanError = null;
        return { port: boundPort, url: this.getLanUrl() };
      } catch (err) {
        lastErr = err;
        try {
          srv.close();
        } catch {
          // ignore
        }
      }
    }

    const msg =
      lastErr instanceof Error ? lastErr.message : "Could not open a local Wi-Fi port.";
    this.lanError = `Couldn't start Wi-Fi access: ${msg}`;
    throw new Error(this.lanError);
  }

  async stopLan(): Promise<void> {
    const srv = this.lanServer;
    this.lanServer = null;
    this.lanPort = null;
    this.lanError = null;
    await closeServer(srv);
  }

  /** Starts the loopback-only listener that `cloudflared` forwards into (never port 3000 directly). */
  async ensureTunnelListener(): Promise<number> {
    this.registerShutdown();
    if (this.tunnelServer && this.tunnelPort !== null) {
      return this.tunnelPort;
    }
    const srv = createListener(() => ({ mode: "anywhere", upstreamPort: this.appPort }));
    const boundPort = await listenServer(srv, 0, "127.0.0.1");
    this.tunnelServer = srv;
    this.tunnelPort = boundPort;
    return boundPort;
  }

  async stopTunnelListener(): Promise<void> {
    const srv = this.tunnelServer;
    this.tunnelServer = null;
    this.tunnelPort = null;
    await closeServer(srv);
  }

  isTailscaleRunning(): boolean {
    return this.tailscaleServer !== null;
  }

  getTailscaleError(): string | null {
    return this.tailscaleError;
  }

  /** Loopback listener `tailscale serve` forwards into, so those phones pair like any other. */
  async startTailscale(port = TAILSCALE_GATEWAY_PORT): Promise<void> {
    this.registerShutdown();
    if (this.tailscaleServer) return;
    const srv = createListener(() => ({ mode: "tailscale", upstreamPort: this.appPort }));
    try {
      await listenServer(srv, port, "127.0.0.1");
      this.tailscaleServer = srv;
      this.tailscaleError = null;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.tailscaleError = `Couldn't open port ${port} for Tailscale: ${reason}`;
      throw new Error(this.tailscaleError);
    }
  }

  async stopTailscale(): Promise<void> {
    const srv = this.tailscaleServer;
    this.tailscaleServer = null;
    this.tailscaleError = null;
    await closeServer(srv);
  }

  async stopAll(): Promise<void> {
    await Promise.all([this.stopLan(), this.stopTunnelListener(), this.stopTailscale()]);
  }
}

const MANAGER_KEY = Symbol.for("shortlisted.phoneAccess.gatewayManager");
type GlobalWithManager = typeof globalThis & { [MANAGER_KEY]?: PhoneGatewayManager };

export function getPhoneGateway(): PhoneGatewayManager {
  const g = globalThis as GlobalWithManager;
  if (!g[MANAGER_KEY]) {
    g[MANAGER_KEY] = new PhoneGatewayManager();
  }
  return g[MANAGER_KEY];
}
