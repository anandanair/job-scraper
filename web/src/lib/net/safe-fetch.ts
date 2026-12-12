import dns from "node:dns/promises";
import net from "node:net";

/**
 * SSRF-hardened fetch for URLs that come from users or scraped content.
 *
 * - Only http(s) URLs.
 * - Every hop's hostname is resolved and rejected if any address is loopback, private,
 *   link-local, CGNAT, multicast, unspecified, or an IPv4-mapped / NAT64 form of those.
 * - Redirects are followed manually (each hop re-checked), up to `maxRedirects`.
 * - The body is read with a byte cap.
 *
 * Limitation: resolution and connection are separate steps, so a DNS server that answers
 * differently between them (DNS rebinding) is not fully prevented. That is acceptable for
 * this single-user app; the main goal is to stop direct and redirect-based SSRF.
 */

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inV4Range(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local / cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];

/** Expands an IPv6 address into 8 hextets (numbers). Returns null if not parseable. */
function expandIPv6(ip: string): number[] | null {
  let addr = ip.toLowerCase();
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);

  // Embedded IPv4 tail (e.g. ::ffff:1.2.3.4)
  const lastColon = addr.lastIndexOf(":");
  const tail = addr.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (!net.isIPv4(tail)) return null;
    const n = ipv4ToInt(tail);
    addr = `${addr.slice(0, lastColon + 1)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (missing < 0) return null;
  const parts = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  const nums = parts.map((p) => parseInt(p || "0", 16));
  return nums.length === 8 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? nums : null;
}

export function isBlockedAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return BLOCKED_V4.some(([base, bits]) => inV4Range(ip, base, bits));
  }
  if (net.isIPv6(ip)) {
    const h = expandIPv6(ip);
    if (!h) return true;
    const allZeroPrefix = h.slice(0, 5).every((x) => x === 0);
    // ::ffff:a.b.c.d (IPv4-mapped) and ::a.b.c.d (deprecated IPv4-compatible)
    if (allZeroPrefix && (h[5] === 0xffff || h[5] === 0)) {
      if (h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) return true; // :: and ::1
      const v4 = `${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`;
      return isBlockedAddress(v4);
    }
    // 64:ff9b::/96 NAT64 -> check embedded IPv4
    if (h[0] === 0x64 && h[1] === 0xff9b && h.slice(2, 6).every((x) => x === 0)) {
      const v4 = `${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`;
      return isBlockedAddress(v4);
    }
    if ((h[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((h[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((h[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true; // not an IP at all
}

/** Throws UnsafeUrlError unless `rawUrl` is http(s) and resolves only to public addresses. */
export async function assertPublicUrl(rawUrl: string | URL): Promise<URL> {
  let url: URL;
  try {
    url = new URL(String(rawUrl));
  } catch {
    throw new UnsafeUrlError("Invalid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError(`Unsupported URL scheme "${url.protocol}". Only http and https are allowed.`);
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (!hostname) throw new UnsafeUrlError("URL has no host.");

  let addresses: string[];
  if (net.isIP(hostname)) {
    addresses = [hostname];
  } else {
    if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
      throw new UnsafeUrlError("Local hostnames are not allowed.");
    }
    try {
      const results = await dns.lookup(hostname, { all: true, verbatim: true });
      addresses = results.map((r) => r.address);
    } catch {
      throw new UnsafeUrlError(`Could not resolve host "${hostname}".`);
    }
  }

  if (addresses.length === 0 || addresses.some(isBlockedAddress)) {
    throw new UnsafeUrlError(`Host "${hostname}" resolves to a private or reserved address.`);
  }
  return url;
}

export interface SafeFetchOptions extends Omit<RequestInit, "redirect" | "signal"> {
  timeoutMs?: number;
  maxRedirects?: number;
}

/** fetch() that validates the URL and every redirect hop with `assertPublicUrl`. */
export async function safeFetch(rawUrl: string | URL, options: SafeFetchOptions = {}): Promise<Response> {
  const { timeoutMs = 15000, maxRedirects = 3, ...init } = options;
  const signal = AbortSignal.timeout(timeoutMs);
  let current = await assertPublicUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(current, { ...init, redirect: "manual", signal });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return res;
      await res.body?.cancel().catch(() => {});
      current = await assertPublicUrl(new URL(location, current));
      continue;
    }
    return res;
  }
  throw new UnsafeUrlError(`Too many redirects (max ${maxRedirects}).`);
}

/** Reads a response body as text, aborting once `maxBytes` is exceeded. */
export async function readTextCapped(res: Response, maxBytes = 5 * 1024 * 1024): Promise<string> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new UnsafeUrlError(`Response too large (${declared} bytes; limit ${maxBytes}).`);
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new UnsafeUrlError(`Response too large (limit ${maxBytes} bytes).`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
