/**
 * Request guard for Shortlisted's API route handlers.
 *
 * Shortlisted's API has no user authentication: it is a single-user app that is meant to
 * run on the user's own machine and uses the Supabase service-role key on the server.
 * The guard keeps that API reachable only by the app's own pages and local scripts:
 *
 *  1. Host allowlist (DNS-rebinding defence): when self-hosted, the Host header must be
 *     a loopback name or one listed in SHORTLISTED_ALLOWED_HOSTS.
 *  2. Cross-site browser requests are rejected (CSRF defence): `Sec-Fetch-Site: cross-site`
 *     or an `Origin` whose host differs from the request's Host.
 *
 * Requests without Origin / Sec-Fetch-Site headers (curl, local scripts) are allowed, as
 * long as the Host check passes. Hosted deployments (Vercel) skip the Host allowlist
 * because their public hostname is not known in advance.
 */

export interface GuardInput {
  method: string;
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
  /** Extra hostnames (no port) allowed in the Host header, e.g. from SHORTLISTED_ALLOWED_HOSTS. */
  allowedHosts?: string[];
  /** True on hosted platforms (e.g. Vercel) where the Host allowlist cannot be known ahead of time. */
  isHosted?: boolean;
}

export type GuardResult = { ok: true } | { ok: false; status: 403; reason: string };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Strips the port from a Host header value, keeping IPv6 brackets. */
export function hostnameOf(hostHeader: string): string {
  const value = hostHeader.trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return end === -1 ? value : value.slice(0, end + 1);
  }
  const colon = value.lastIndexOf(":");
  return colon === -1 ? value : value.slice(0, colon);
}

export function parseAllowedHosts(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

export function checkApiRequest(input: GuardInput): GuardResult {
  const host = input.host?.trim().toLowerCase() || "";
  const method = input.method.toUpperCase();
  const isSafeMethod = method === "GET" || method === "HEAD" || method === "OPTIONS";

  if (!input.isHosted) {
    const hostname = host ? hostnameOf(host) : "";
    const allowed = new Set([...LOOPBACK_HOSTS, ...(input.allowedHosts || [])]);
    if (!hostname || !allowed.has(hostname)) {
      return {
        ok: false,
        status: 403,
        reason: `Host "${hostname || "(missing)"}" is not allowed. Add it to SHORTLISTED_ALLOWED_HOSTS to permit access.`,
      };
    }
  }

  if (input.secFetchSite === "cross-site") {
    return { ok: false, status: 403, reason: "Cross-site requests are not allowed." };
  }

  const origin = input.origin?.trim();
  if (origin) {
    if (origin === "null") {
      if (!isSafeMethod) {
        return { ok: false, status: 403, reason: "Opaque-origin requests are not allowed." };
      }
    } else {
      let originHost: string;
      try {
        originHost = new URL(origin).host.toLowerCase();
      } catch {
        return { ok: false, status: 403, reason: "Malformed Origin header." };
      }
      if (!host || originHost !== host) {
        return { ok: false, status: 403, reason: "Cross-origin requests are not allowed." };
      }
    }
  }

  return { ok: true };
}
