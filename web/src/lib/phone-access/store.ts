import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getMetaDir } from "@/lib/meta-dir";
import { normalizeTailscaleHost, sanitizeDeviceName } from "./policy";
import type {
  PairedDevice,
  PairedDevicePublic,
  PhoneAccessConfig,
  PhoneConnectionMode,
} from "./types";

export const DEFAULT_LAN_PORT = 3456;
/** Fixed, because the user's `tailscale serve` setup keeps pointing at it. Outside the Wi-Fi fallback range. */
export const TAILSCALE_GATEWAY_PORT = 3480;
export const DEVICE_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const DEVICE_RENEW_INTERVAL_MS = 60 * 60 * 1000; // renew at most once/hour
const CONFIG_FILE_NAME = "phone-access.json";

export function defaultPhoneAccessConfig(): PhoneAccessConfig {
  return {
    version: 1,
    wifiEnabled: false,
    lanPort: DEFAULT_LAN_PORT,
    preferredIp: null,
    tailscaleHost: null,
    devices: [],
  };
}

export function getPhoneAccessConfigPath(metaDir: string = getMetaDir()): string {
  return path.join(/*turbopackIgnore: true*/ metaDir, CONFIG_FILE_NAME);
}

export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generateDeviceToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function toPublicDevice(device: PairedDevice): PairedDevicePublic {
  return {
    id: device.id,
    name: device.name,
    createdAt: device.createdAt,
    lastSeenAt: device.lastSeenAt,
    expiresAt: device.expiresAt,
    via: device.via,
  };
}

function isValidPort(port: unknown): port is number {
  return typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;
}

export function loadPhoneAccessConfig(metaDir?: string): PhoneAccessConfig {
  const filePath = getPhoneAccessConfigPath(metaDir);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
      return defaultPhoneAccessConfig();
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PhoneAccessConfig>;
    const devices = Array.isArray(parsed.devices)
      ? parsed.devices.filter(
          (d): d is PairedDevice =>
            Boolean(d) &&
            typeof d.id === "string" &&
            typeof d.name === "string" &&
            typeof d.tokenHash === "string" &&
            typeof d.createdAt === "string" &&
            typeof d.lastSeenAt === "string" &&
            typeof d.expiresAt === "string" &&
            (d.via === "wifi" || d.via === "anywhere" || d.via === "tailscale")
        )
      : [];
    return {
      version: 1,
      wifiEnabled: Boolean(parsed.wifiEnabled),
      lanPort: isValidPort(parsed.lanPort) ? parsed.lanPort : DEFAULT_LAN_PORT,
      preferredIp: typeof parsed.preferredIp === "string" ? parsed.preferredIp : null,
      tailscaleHost: normalizeTailscaleHost(parsed.tailscaleHost),
      devices,
    };
  } catch {
    return defaultPhoneAccessConfig();
  }
}

export function savePhoneAccessConfig(config: PhoneAccessConfig, metaDir?: string): void {
  const resolvedMetaDir = metaDir ?? getMetaDir();
  fs.mkdirSync(/*turbopackIgnore: true*/ resolvedMetaDir, { recursive: true });
  const filePath = getPhoneAccessConfigPath(resolvedMetaDir);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ tmpPath, JSON.stringify(config, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(/*turbopackIgnore: true*/ tmpPath, filePath);
}

export function pruneExpiredDevices(config: PhoneAccessConfig, now = Date.now()): PhoneAccessConfig {
  const kept = config.devices.filter((d) => {
    const exp = Date.parse(d.expiresAt);
    return Number.isFinite(exp) && exp > now;
  });
  if (kept.length === config.devices.length) return config;
  return { ...config, devices: kept };
}

export function addPairedDevice(
  input: { name: string; via: PhoneConnectionMode; now?: number },
  metaDir?: string
): { device: PairedDevice; rawToken: string; config: PhoneAccessConfig } {
  const now = input.now ?? Date.now();
  const rawToken = generateDeviceToken();
  const isoNow = new Date(now).toISOString();
  const device: PairedDevice = {
    id: crypto.randomUUID(),
    name: sanitizeDeviceName(input.name),
    tokenHash: hashDeviceToken(rawToken),
    createdAt: isoNow,
    lastSeenAt: isoNow,
    expiresAt: new Date(now + DEVICE_SESSION_TTL_MS).toISOString(),
    via: input.via,
  };
  const current = pruneExpiredDevices(loadPhoneAccessConfig(metaDir), now);
  const next: PhoneAccessConfig = {
    ...current,
    devices: [...current.devices, device],
  };
  savePhoneAccessConfig(next, metaDir);
  return { device, rawToken, config: next };
}

/**
 * Verifies a raw device cookie token against stored SHA-256 hashes (timing-safe).
 * Refreshes lastSeenAt / expiresAt on disk at most once per hour.
 */
export function authenticateDeviceToken(
  rawToken: string | null | undefined,
  metaDir?: string,
  now = Date.now()
): PairedDevice | null {
  if (!rawToken || rawToken.length < 16) return null;
  const candidateHash = hashDeviceToken(rawToken);
  const candidateBuf = Buffer.from(candidateHash, "hex");

  const loaded = loadPhoneAccessConfig(metaDir);
  let matched: PairedDevice | null = null;
  for (const device of loaded.devices) {
    if (device.tokenHash.length !== candidateHash.length) continue;
    const storedBuf = Buffer.from(device.tokenHash, "hex");
    if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
      matched = device;
      break;
    }
  }
  if (!matched) return null;

  const expiresMs = Date.parse(matched.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now) {
    // Expired — prune quietly.
    savePhoneAccessConfig(pruneExpiredDevices(loaded, now), metaDir);
    return null;
  }

  const lastSeenMs = Date.parse(matched.lastSeenAt);
  if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > DEVICE_RENEW_INTERVAL_MS) {
    const updatedDevice: PairedDevice = {
      ...matched,
      lastSeenAt: new Date(now).toISOString(),
      expiresAt: new Date(now + DEVICE_SESSION_TTL_MS).toISOString(),
    };
    const next: PhoneAccessConfig = {
      ...pruneExpiredDevices(loaded, now),
      devices: loaded.devices.map((d) => (d.id === matched!.id ? updatedDevice : d)),
    };
    savePhoneAccessConfig(next, metaDir);
    return updatedDevice;
  }

  return matched;
}

export function renamePairedDevice(
  deviceId: string,
  name: string,
  metaDir?: string
): PairedDevice | null {
  const current = loadPhoneAccessConfig(metaDir);
  const idx = current.devices.findIndex((d) => d.id === deviceId);
  if (idx === -1) return null;
  const updated: PairedDevice = {
    ...current.devices[idx],
    name: sanitizeDeviceName(name, current.devices[idx].name),
  };
  const devices = [...current.devices];
  devices[idx] = updated;
  savePhoneAccessConfig({ ...current, devices }, metaDir);
  return updated;
}

export function revokePairedDevice(deviceId: string, metaDir?: string): boolean {
  const current = loadPhoneAccessConfig(metaDir);
  const nextDevices = current.devices.filter((d) => d.id !== deviceId);
  if (nextDevices.length === current.devices.length) return false;
  savePhoneAccessConfig({ ...current, devices: nextDevices }, metaDir);
  return true;
}

/** Forgets every phone paired one way, e.g. "anywhere" phones once their one-time link is gone. */
export function removeDevicesVia(via: PhoneConnectionMode, metaDir?: string): number {
  const current = loadPhoneAccessConfig(metaDir);
  const devices = current.devices.filter((d) => d.via !== via);
  const removed = current.devices.length - devices.length;
  if (removed > 0) savePhoneAccessConfig({ ...current, devices }, metaDir);
  return removed;
}

export function setTailscaleHost(rawHost: string | null, metaDir?: string): string | null {
  const normalized = normalizeTailscaleHost(rawHost);
  if (rawHost && rawHost.trim() && !normalized) {
    throw new Error("Enter a valid hostname like my-laptop.tailnet.ts.net (without https:// or a port).");
  }
  const current = loadPhoneAccessConfig(metaDir);
  savePhoneAccessConfig({ ...current, tailscaleHost: normalized }, metaDir);
  return normalized;
}
