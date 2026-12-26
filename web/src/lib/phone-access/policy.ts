/**
 * Security policy helpers for Phone Access:
 * - Sensitive route blocking (paired phones get full job-hunt access, never host controls)
 * - Protected app_settings keys (AI keys, GitHub link, automation mode)
 * - Private LAN IP validation
 * - Friendly device label parsing
 * - Tailscale hostname validation
 */

export const PHONE_BLOCKED_MESSAGE = "This action is only available on your computer.";

/** Keys inside app_settings that a paired phone may never modify. */
export const PROTECTED_PHONE_SETTINGS_KEYS = new Set([
  "llm_provider",
  "llm_model",
  "llm_api_key",
  "llm_base_url",
  "llm_tier",
  "llm_max_rpm",
  "llm_request_delay_seconds",
  "llm_daily_request_budget",
  "sorter_provider",
  "sorter_api_key",
  "github_repo_owner",
  "github_repo_name",
  "automation_mode",
]);

function normalizePath(pathname: string): string {
  const base = pathname.split("?")[0] || "/";
  if (base.length > 1 && base.endsWith("/")) return base.slice(0, -1);
  return base;
}

/**
 * Returns true when an HTTP method + path must be refused for paired phones.
 * Enforced in the gateway BEFORE forwarding to Next.js (covers /api/data/restore too,
 * which is outside proxy.ts's matcher).
 */
export function isPhoneRouteBlocked(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  const p = normalizePath(pathname);

  // Pairing & phone access management: desktop only.
  if (p === "/api/phone-access" || p.startsWith("/api/phone-access/")) return true;

  // Backups, restores, database moves & disk info.
  if (p === "/api/data" || p.startsWith("/api/data/")) return true;

  // Setup wizard (except read-only geo location lookup).
  if (p === "/api/setup" || p.startsWith("/api/setup/")) {
    return !(m === "GET" && p === "/api/setup/locations");
  }

  // Connection tests use stored API keys.
  if (p === "/api/settings/test-llm" || p === "/api/settings/test-sorter") return true;

  // Host updates, fork sync, OS schedule, updater status.
  if (
    p === "/api/system/app-update" ||
    p.startsWith("/api/system/app-update/") ||
    p === "/api/system/fork-sync" ||
    p.startsWith("/api/system/fork-sync/") ||
    p === "/api/system/local-schedule" ||
    p.startsWith("/api/system/local-schedule/") ||
    p === "/api/system/update-status" ||
    p.startsWith("/api/system/update-status/")
  ) {
    return true;
  }

  // Schema migrations can mutate DDL.
  if (p === "/api/system/schema-status" && m !== "GET" && m !== "HEAD") return true;

  // Remote shell/worker spawning and cancellation. Phones use /api/job-search, which takes no options.
  if (p === "/api/system/trigger-workflow" && m !== "GET" && m !== "HEAD") return true;

  // Demo mode toggle changes real vs sample database routing.
  if (p === "/api/demo" && m !== "GET" && m !== "HEAD") return true;

  return false;
}

/** Strips any IPv4-mapped IPv6 prefix (e.g. "::ffff:192.168.1.5" -> "192.168.1.5"). */
export function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith("::ffff:")) return trimmed.slice(7);
  return trimmed;
}

/** True for RFC1918 private IPv4, loopback IPv4/IPv6, and link-local IPv4 (169.254.*). */
export function isPrivateLanIp(raw: string | null | undefined): boolean {
  const ip = normalizeIp(raw);
  if (!ip) return false;
  if (ip === "::1" || ip === "localhost") return true;
  // Local IPv6 ULA (fc00::/7) and link-local (fe80::/10)
  if (/^(fc|fd)[0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip)) return true;

  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 127) return true; // loopback
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 169 && b === 254) return true; // link-local
  return false;
}

/** True when an IPv4 address belongs to Tailscale's CGNAT range (100.64.0.0/10). */
export function isTailscaleIp(raw: string | null | undefined): boolean {
  const ip = normalizeIp(raw);
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const a = Number(parts[0]);
  const b = Number(parts[1]);
  return a === 100 && b >= 64 && b <= 127;
}

/** Turns a browser User-Agent into a short, human-readable label like "iPhone · Safari". */
export function parseDeviceLabel(userAgent: string | null | undefined): string {
  const ua = (userAgent || "").trim();
  if (!ua) return "Phone browser";

  let device = "Phone";
  if (/iPhone/i.test(ua)) device = "iPhone";
  else if (/iPad/i.test(ua)) device = "iPad";
  else if (/Android/i.test(ua)) device = /Mobile/i.test(ua) ? "Android phone" : "Android tablet";
  else if (/Macintosh|Mac OS X/i.test(ua)) device = "Mac";
  else if (/Windows/i.test(ua)) device = "Windows PC";
  else if (/Linux/i.test(ua)) device = "Linux device";

  let browser = "Browser";
  if (/EdgiOS|EdgA|Edg\//i.test(ua)) browser = "Edge";
  else if (/FxiOS|Firefox/i.test(ua)) browser = "Firefox";
  else if (/CriOS|Chrome/i.test(ua)) browser = "Chrome";
  else if (/Safari/i.test(ua)) browser = "Safari";

  return `${device} · ${browser}`;
}

/** Validates and normalizes a Tailscale or custom DNS hostname (no protocol, path, or port). */
export function normalizeTailscaleHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim().toLowerCase();
  if (!value) return null;
  // Strip optional trailing dot from Tailscale DNSName output (e.g. "laptop.tailnet.ts.net.")
  if (value.endsWith(".")) value = value.slice(0, -1);
  // Reject schemes, slashes, whitespace, ports, wildcards
  if (
    value.includes("://") ||
    value.includes("/") ||
    value.includes(":") ||
    value.includes("*") ||
    /\s/.test(value)
  ) {
    return null;
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(value)) {
    return null;
  }
  return value;
}

/** Sanitizes a user-supplied device name (trimmed, capped at 60 chars). */
export function sanitizeDeviceName(raw: string | null | undefined, fallback = "Paired phone"): string {
  const cleaned = (raw || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 60);
  return cleaned || fallback;
}
