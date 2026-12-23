import crypto from "crypto";

export const PHONE_GATEWAY_HEADER = "x-shortlisted-phone-gateway";
export const PHONE_DEVICE_HEADER = "x-shortlisted-phone-device";
export const PHONE_COOKIE_NAME = "shortlisted_phone";
export const PAIR_CLAIM_COOKIE_NAME = "shortlisted_pair_claim";

const SECRET_KEY = Symbol.for("shortlisted.phoneAccess.gatewaySecret");

type GlobalWithSecret = typeof globalThis & {
  [SECRET_KEY]?: string;
};

/**
 * Per-process secret shared between the built-in Phone Gateway and Next.js proxy.ts.
 * Lives exclusively in memory on globalThis so separate route bundles and proxy share it.
 */
export function getGatewaySecret(): string {
  const g = globalThis as GlobalWithSecret;
  if (!g[SECRET_KEY]) {
    g[SECRET_KEY] = crypto.randomBytes(32).toString("hex");
  }
  return g[SECRET_KEY];
}

/** Timing-safe verification of the internal gateway header. */
export function verifyGatewayHeader(headerValue: string | null | undefined): boolean {
  if (!headerValue) return false;
  const expected = getGatewaySecret();
  const a = Buffer.from(headerValue, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * True when the current request arrived through the Phone Gateway from an approved phone.
 * Checks both the device header and the internal gateway secret for defense-in-depth.
 */
export function isPhoneRequest(headers: Headers): boolean {
  const deviceId = headers.get(PHONE_DEVICE_HEADER);
  if (!deviceId) return false;
  return verifyGatewayHeader(headers.get(PHONE_GATEWAY_HEADER));
}

export function getPhoneDeviceId(headers: Headers): string | null {
  if (!isPhoneRequest(headers)) return null;
  return headers.get(PHONE_DEVICE_HEADER);
}
