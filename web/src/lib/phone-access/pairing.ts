import crypto from "crypto";
import { parseDeviceLabel, sanitizeDeviceName } from "./policy";
import { addPairedDevice } from "./store";
import type {
  PairedDevice,
  PendingPairRequestPublic,
  PhoneConnectionMode,
} from "./types";

export const PAIR_CODE_TTL_MS = 3 * 60 * 1000; // 3 minutes
export const APPROVAL_TTL_MS = 3 * 60 * 1000; // 3 minutes to click Allow
export const TOKEN_HANDOFF_TTL_MS = 60 * 1000; // 60 s for phone to collect approved cookie
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const MAX_PENDING_REQUESTS = 5;

interface PairSession {
  id: string;
  codeHash: string;
  mode: PhoneConnectionMode;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

interface PendingRequest {
  id: string;
  claimHash: string;
  deviceName: string;
  ip: string;
  via: PhoneConnectionMode;
  createdAt: number;
  expiresAt: number;
  status: "pending" | "approved" | "denied";
  /** Held ONLY in memory for up to 60s until the phone polls /status and receives the cookie. */
  approvedToken?: string;
  approvedAt?: number;
  device?: PairedDevice;
}

interface PairingState {
  sessions: Map<string, PairSession>;
  requests: Map<string, PendingRequest>;
  attemptsByIp: Map<string, number[]>;
}

const STATE_KEY = Symbol.for("shortlisted.phoneAccess.pairingState");
type GlobalWithPairing = typeof globalThis & { [STATE_KEY]?: PairingState };

function getState(): PairingState {
  const g = globalThis as GlobalWithPairing;
  if (!g[STATE_KEY]) {
    g[STATE_KEY] = {
      sessions: new Map(),
      requests: new Map(),
      attemptsByIp: new Map(),
    };
  }
  return g[STATE_KEY];
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

function prune(now = Date.now()): void {
  const state = getState();
  for (const [id, s] of state.sessions) {
    if (s.used || s.expiresAt <= now) state.sessions.delete(id);
  }
  for (const [id, r] of state.requests) {
    if (r.status === "pending" && r.expiresAt <= now) state.requests.delete(id);
    else if (r.status === "denied" && now - r.createdAt > APPROVAL_TTL_MS) state.requests.delete(id);
    else if (
      r.status === "approved" &&
      (!r.approvedToken || now - (r.approvedAt ?? r.createdAt) > TOKEN_HANDOFF_TTL_MS)
    ) {
      state.requests.delete(id);
    }
  }
  for (const [ip, times] of state.attemptsByIp) {
    const fresh = times.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) state.attemptsByIp.delete(ip);
    else state.attemptsByIp.set(ip, fresh);
  }
}

export function resetPairingStateForTests(): void {
  const g = globalThis as GlobalWithPairing;
  delete g[STATE_KEY];
}

function checkRateLimit(ip: string, now = Date.now()): boolean {
  const state = getState();
  const key = ip || "unknown";
  const recent = (state.attemptsByIp.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) return false;
  recent.push(now);
  state.attemptsByIp.set(key, recent);
  return true;
}

/** Creates a single-use pairing code valid for 3 minutes. */
export function createPairSession(
  mode: PhoneConnectionMode,
  now = Date.now()
): { pairId: string; code: string; expiresAt: string } {
  prune(now);
  const state = getState();
  // Keep at most 3 live QR codes per session to avoid buildup.
  if (state.sessions.size >= 3) {
    const oldest = state.sessions.keys().next().value;
    if (oldest) state.sessions.delete(oldest);
  }
  const pairId = crypto.randomUUID();
  const code = crypto.randomBytes(24).toString("base64url");
  const expiresAt = now + PAIR_CODE_TTL_MS;
  state.sessions.set(pairId, {
    id: pairId,
    codeHash: sha256(code),
    mode,
    createdAt: now,
    expiresAt,
    used: false,
  });
  return { pairId, code, expiresAt: new Date(expiresAt).toISOString() };
}

export type ClaimPairResult =
  | { ok: true; claimToken: string; request: PendingPairRequestPublic }
  | { ok: false; status: number; reason: string };

/** Claims a scanned QR code and queues a desktop approval prompt. */
export function claimPairCode(
  code: string | null | undefined,
  ip: string,
  userAgent: string | null | undefined,
  now = Date.now()
): ClaimPairResult {
  prune(now);
  if (!checkRateLimit(ip, now)) {
    return { ok: false, status: 429, reason: "Too many attempts. Wait a minute and try again." };
  }
  if (!code || code.length < 16) {
    return { ok: false, status: 400, reason: "This pairing link isn't valid." };
  }

  const state = getState();
  const candidateHash = sha256(code);
  let matched: PairSession | null = null;
  for (const session of state.sessions.values()) {
    if (!session.used && session.expiresAt > now && timingSafeHexEqual(session.codeHash, candidateHash)) {
      matched = session;
      break;
    }
  }
  if (!matched) {
    return {
      ok: false,
      status: 403,
      reason: "This pairing code expired or was already used. Show a new QR code on your computer.",
    };
  }

  const pendingCount = Array.from(state.requests.values()).filter((r) => r.status === "pending").length;
  if (pendingCount >= MAX_PENDING_REQUESTS) {
    return {
      ok: false,
      status: 429,
      reason: "Too many phones are waiting for approval. Check your computer first.",
    };
  }

  // Mark code used immediately (single-use!).
  matched.used = true;
  state.sessions.delete(matched.id);

  const claimToken = crypto.randomBytes(24).toString("base64url");
  const request: PendingRequest = {
    id: crypto.randomUUID(),
    claimHash: sha256(claimToken),
    deviceName: parseDeviceLabel(userAgent),
    ip: ip || "unknown",
    via: matched.mode,
    createdAt: now,
    expiresAt: now + APPROVAL_TTL_MS,
    status: "pending",
  };
  state.requests.set(request.id, request);

  return {
    ok: true,
    claimToken,
    request: toPublicRequest(request),
  };
}

function toPublicRequest(r: PendingRequest): PendingPairRequestPublic {
  return {
    id: r.id,
    deviceName: r.deviceName,
    ip: r.ip,
    via: r.via,
    createdAt: new Date(r.createdAt).toISOString(),
    expiresAt: new Date(r.expiresAt).toISOString(),
  };
}

export function listPendingPairRequests(now = Date.now()): PendingPairRequestPublic[] {
  prune(now);
  return Array.from(getState().requests.values())
    .filter((r) => r.status === "pending")
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublicRequest);
}

/** Desktop approves a waiting phone and persists its hashed token. */
export function approvePairRequest(
  requestId: string,
  customName?: string | null,
  metaDir?: string,
  now = Date.now()
): { ok: true; device: PairedDevice } | { ok: false; reason: string } {
  prune(now);
  const req = getState().requests.get(requestId);
  if (!req || req.status !== "pending") {
    return { ok: false, reason: "This pairing request already expired or was handled." };
  }
  const finalName = sanitizeDeviceName(customName, req.deviceName);
  const { device, rawToken } = addPairedDevice({ name: finalName, via: req.via, now }, metaDir);
  req.status = "approved";
  req.deviceName = finalName;
  req.approvedToken = rawToken;
  req.approvedAt = now;
  req.device = device;
  return { ok: true, device };
}

/** Desktop denies a waiting phone. */
export function denyPairRequest(requestId: string, now = Date.now()): boolean {
  prune(now);
  const req = getState().requests.get(requestId);
  if (!req || req.status !== "pending") return false;
  req.status = "denied";
  return true;
}

export type ClaimStatusResult =
  | { status: "pending"; deviceName: string }
  | { status: "approved"; deviceToken: string; via: PhoneConnectionMode }
  | { status: "denied" }
  | { status: "expired" };

/** True while this phone's earlier scan is still waiting, so refreshing the page can carry on with it. */
export function hasActiveClaim(claimToken: string | null | undefined, now = Date.now()): boolean {
  prune(now);
  if (!claimToken || claimToken.length < 16) return false;
  const candidateHash = sha256(claimToken);
  for (const r of getState().requests.values()) {
    if (r.status !== "denied" && timingSafeHexEqual(r.claimHash, candidateHash)) return true;
  }
  return false;
}

/**
 * Polled by the phone using its short-lived claim cookie.
 * Once approved, returns the raw device token EXACTLY ONCE and wipes it from memory.
 */
export function consumeClaimStatus(
  claimToken: string | null | undefined,
  now = Date.now()
): ClaimStatusResult {
  prune(now);
  if (!claimToken || claimToken.length < 16) return { status: "expired" };
  const candidateHash = sha256(claimToken);
  const state = getState();

  let matched: PendingRequest | null = null;
  for (const r of state.requests.values()) {
    if (timingSafeHexEqual(r.claimHash, candidateHash)) {
      matched = r;
      break;
    }
  }
  if (!matched) return { status: "expired" };

  if (matched.status === "pending") {
    return { status: "pending", deviceName: matched.deviceName };
  }
  if (matched.status === "denied") {
    state.requests.delete(matched.id);
    return { status: "denied" };
  }
  if (matched.status === "approved" && matched.approvedToken) {
    const token = matched.approvedToken;
    const via = matched.via;
    // Consume immediately so a second poll can never retrieve the token again.
    delete matched.approvedToken;
    state.requests.delete(matched.id);
    return { status: "approved", deviceToken: token, via };
  }
  state.requests.delete(matched.id);
  return { status: "expired" };
}
