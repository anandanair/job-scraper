import { describe, expect, it } from "vitest";
import { checkApiRequest, hostnameOf, parseAllowedHosts } from "./request-guard";

const base = { method: "POST", host: "localhost:3000", origin: null, secFetchSite: null };

describe("checkApiRequest", () => {
  it("allows local scripts without Origin", () => {
    expect(checkApiRequest(base).ok).toBe(true);
    expect(checkApiRequest({ ...base, host: "127.0.0.1:3000" }).ok).toBe(true);
    expect(checkApiRequest({ ...base, host: "[::1]:3000" }).ok).toBe(true);
  });

  it("allows same-origin browser requests", () => {
    expect(
      checkApiRequest({ ...base, origin: "http://localhost:3000", secFetchSite: "same-origin" }).ok
    ).toBe(true);
  });

  it("rejects cross-site and cross-origin requests (CSRF)", () => {
    expect(checkApiRequest({ ...base, secFetchSite: "cross-site" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, origin: "https://evil.test" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, origin: "http://localhost:4000" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, origin: "null" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, method: "GET", origin: "null" }).ok).toBe(true);
  });

  it("rejects non-loopback Host headers (DNS rebinding / LAN)", () => {
    expect(checkApiRequest({ ...base, host: "evil.test:3000" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, host: "192.168.1.20:3000" }).ok).toBe(false);
    expect(checkApiRequest({ ...base, host: null }).ok).toBe(false);
  });

  it("honours SHORTLISTED_ALLOWED_HOSTS and hosted mode", () => {
    expect(checkApiRequest({ ...base, host: "shortlisted.lan:3000", allowedHosts: ["shortlisted.lan"] }).ok).toBe(true);
    expect(checkApiRequest({ ...base, host: "my-app.vercel.app", isHosted: true }).ok).toBe(true);
    expect(
      checkApiRequest({ ...base, host: "my-app.vercel.app", isHosted: true, origin: "https://evil.test" }).ok
    ).toBe(false);
  });
});

describe("helpers", () => {
  it("hostnameOf strips ports and keeps IPv6 brackets", () => {
    expect(hostnameOf("LocalHost:3000")).toBe("localhost");
    expect(hostnameOf("[::1]:3000")).toBe("[::1]");
    expect(hostnameOf("example.com")).toBe("example.com");
  });

  it("parseAllowedHosts splits and normalises", () => {
    expect(parseAllowedHosts(" A.lan, b.lan ,,")).toEqual(["a.lan", "b.lan"]);
    expect(parseAllowedHosts(undefined)).toEqual([]);
  });
});
