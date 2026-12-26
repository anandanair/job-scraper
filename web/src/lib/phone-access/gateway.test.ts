import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { handleGatewayRequest, handleGatewayUpgrade, resolveNormalizedPathname } from "./gateway";
import { hasPhoneMarker } from "./marker";
import { approvePairRequest, claimPairCode, consumeClaimStatus, createPairSession, listPendingPairRequests, resetPairingStateForTests } from "./pairing";
import { PHONE_DEVICE_HEADER, verifyGatewayHeader, PHONE_GATEWAY_HEADER } from "./secret";
import { revokePairedDevice } from "./store";

const tempDirs: string[] = [];
const servers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-phone-gw-"));
  tempDirs.push(dir);
  return dir;
}

async function startServer(handler: http.RequestListener): Promise<number> {
  const srv = http.createServer(handler);
  servers.push(srv);
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const addr = srv.address();
  return typeof addr === "object" && addr ? addr.port : 0;
}

afterEach(async () => {
  resetPairingStateForTests();
  while (servers.length > 0) {
    const srv = servers.pop()!;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
      srv.closeAllConnections?.();
    });
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("resolveNormalizedPathname", () => {
  it("normalizes percent-encoding and traversal attempts", () => {
    expect(resolveNormalizedPathname("/api/data%2frestore")).toBe("/api/data/restore");
    expect(resolveNormalizedPathname("/api/jobs/../data/restore")).toBe("/api/data/restore");
    expect(resolveNormalizedPathname("//api//phone-access/status?foo=1")).toBe("/api/phone-access/status");
  });
});

describe("Phone Gateway end-to-end", () => {
  it("blocks unauthenticated requests, runs pairing flow, proxies allowed routes, blocks sensitive routes, and revokes immediately", async () => {
    const metaDir = makeTempDir();
    let lastUpstreamHeaders = null as http.IncomingHttpHeaders | null;
    const upstreamPort = await startServer((req, res) => {
      lastUpstreamHeaders = req.headers;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, path: req.url }));
    });

    const gatewayPort = await startServer((req, res) => {
      handleGatewayRequest(req, res, {
        mode: "wifi",
        upstreamPort,
        metaDir,
      });
    });

    const base = `http://127.0.0.1:${gatewayPort}`;

    // 1. Unauthenticated API returns 401 JSON; HTML returns 401 pairing instructions.
    const unauthApi = await fetch(`${base}/api/jobs/list`);
    expect(unauthApi.status).toBe(401);

    const unauthHtml = await fetch(`${base}/`, { headers: { Accept: "text/html" } });
    expect(unauthHtml.status).toBe(401);
    expect(await unauthHtml.text()).toContain("isn&apos;t paired yet");

    // 2. Pair via single-use code + desktop approval.
    const { createPairSession, listPendingPairRequests } = await import("./pairing");
    const { code } = createPairSession("wifi");
    // Opening the page (e.g. a chat app's link preview) must not use up the code.
    const pairPageRes = await fetch(`${base}/__shortlisted_pair?code=${encodeURIComponent(code)}`);
    expect(pairPageRes.status).toBe(200);
    expect(listPendingPairRequests()).toHaveLength(0);

    const claimUrl = `${base}/__shortlisted_pair/claim?code=${encodeURIComponent(code)}`;
    const crossSite = await fetch(claimUrl, { method: "POST", headers: { Origin: "https://evil.example" } });
    expect(crossSite.status).toBe(403);
    const claimRes = await fetch(claimUrl, { method: "POST" });
    expect(await claimRes.json()).toEqual({ status: "pending" });
    const claimCookie = (claimRes.headers.get("set-cookie") || "").split(";")[0];
    expect(claimCookie).toContain("shortlisted_pair_claim=");

    // Refreshing carries on with the same request; another phone can't reuse the code.
    const refreshed = await fetch(claimUrl, { method: "POST", headers: { Cookie: claimCookie } });
    expect(await refreshed.json()).toEqual({ status: "pending" });
    expect((await fetch(claimUrl, { method: "POST" })).status).toBe(403);

    const pending = listPendingPairRequests();
    expect(pending).toHaveLength(1);
    const approved = approvePairRequest(pending[0].id, "Test Phone", metaDir);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    const statusRes = await fetch(`${base}/__shortlisted_pair/status`, {
      headers: { Cookie: claimCookie },
    });
    expect(await statusRes.json()).toEqual({ status: "approved" });
    const setCookies = statusRes.headers.getSetCookie();
    const deviceCookie = setCookies
      .find((c) => c.startsWith("shortlisted_phone="))
      ?.split(";")[0];
    expect(deviceCookie).toBeTruthy();

    // 3. Allowed route forwards to upstream with verified internal gateway headers.
    const okRes = await fetch(`${base}/api/jobs/list`, {
      headers: {
        Cookie: deviceCookie!,
        [PHONE_DEVICE_HEADER]: "spoofed-id",
      },
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true, path: "/api/jobs/list" });
    expect(lastUpstreamHeaders?.[PHONE_DEVICE_HEADER]).toBe(approved.device.id);
    expect(verifyGatewayHeader(String(lastUpstreamHeaders?.[PHONE_GATEWAY_HEADER] || ""))).toBe(true);

    // Every visit renews the phone's 30-day cookie; a paired phone that scans again just opens the app.
    const renewed = okRes.headers.getSetCookie().find((c) => c.startsWith("shortlisted_phone="));
    expect(renewed).toContain(deviceCookie!);
    expect(renewed).toContain("Max-Age=2592000");
    expect(renewed).toContain("HttpOnly");
    // A readable marker (no secret in it) tells the page it's on a phone.
    for (const cookies of [setCookies, okRes.headers.getSetCookie()]) {
      const marker = cookies.find((c) => c.startsWith("shortlisted_on_phone="));
      expect(marker).toContain("shortlisted_on_phone=1;");
      expect(marker).not.toContain("HttpOnly");
    }
    expect(hasPhoneMarker("a=b; shortlisted_on_phone=1")).toBe(true);
    expect(hasPhoneMarker("a=b; not_shortlisted_on_phone=1")).toBe(false);
    const rescan = await fetch(claimUrl, { method: "POST", headers: { Cookie: deviceCookie! } });
    expect(await rescan.json()).toEqual({ status: "paired" });

    // Home-screen files load without a cookie, and carry no phone identity or cookies upstream.
    const manifest = await fetch(`${base}/manifest.json`, { headers: { Cookie: "a=b" } });
    expect(manifest.status).toBe(200);
    expect(lastUpstreamHeaders?.[PHONE_GATEWAY_HEADER]).toBeUndefined();
    expect(lastUpstreamHeaders?.cookie).toBeUndefined();
    expect((await fetch(`${base}/logo-mark.png`)).status).toBe(401);

    // 4. Sensitive routes (including encoded/traversal variants) are blocked with 403.
    const blocked1 = await fetch(`${base}/api/phone-access/status`, {
      headers: { Cookie: deviceCookie! },
    });
    expect(blocked1.status).toBe(403);

    const blocked2 = await fetch(`${base}/api/jobs/../data/restore`, {
      method: "POST",
      headers: { Cookie: deviceCookie! },
    });
    expect(blocked2.status).toBe(403);

    // Double-slash / encoded bypass attempt must also be blocked.
    const blocked3 = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: gatewayPort,
          path: "//api//data%2frestore",
          method: "POST",
          headers: { Cookie: deviceCookie! },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }
      );
      req.on("error", reject);
      req.end();
    });
    expect(blocked3).toBe(403);

    // 5. Cross-origin POST is rejected with 403.
    const csrfRes = await fetch(`${base}/api/home/habit`, {
      method: "POST",
      headers: {
        Cookie: deviceCookie!,
        Origin: "https://evil.example",
      },
    });
    expect(csrfRes.status).toBe(403);

    // 6. Revoking immediately locks the phone out.
    expect(revokePairedDevice(approved.device.id, metaDir)).toBe(true);
    const revokedRes = await fetch(`${base}/api/jobs/list`, {
      headers: { Cookie: deviceCookie! },
    });
    expect(revokedRes.status).toBe(401);
  });
});

describe("live updates while developing", () => {
  it("are passed on for a paired phone, only on their own path", async () => {
    const metaDir = makeTempDir();
    const seen: http.IncomingHttpHeaders[] = [];
    const upstreamPort = await startServer((_, res) => res.end());
    servers.at(-1)!.on("upgrade", (req, socket) => {
      seen.push(req.headers);
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nhello");
      socket.on("error", () => {});
      socket.on("end", () => socket.end());
    });
    const gatewayPort = await startServer((_, res) => res.end());
    servers.at(-1)!.on("upgrade", (req, socket, head) => handleGatewayUpgrade(req, socket, head, { mode: "wifi", upstreamPort, metaDir }));

    const claimed = claimPairCode(createPairSession("wifi").code, "127.0.0.1", null);
    if (!claimed.ok) throw new Error(claimed.reason);
    approvePairRequest(listPendingPairRequests()[0].id, "Test Phone", metaDir);
    const status = consumeClaimStatus(claimed.claimToken);
    if (status.status !== "approved") throw new Error(status.status);
    const cookie = `shortlisted_phone=${status.deviceToken}`;

    /** What the phone gets: the first bytes after the switch, or null when the link is refused. */
    const connect = (path: string, headers: http.OutgoingHttpHeaders) =>
      new Promise<string | null>((resolve) => {
        const req = http.request({ hostname: "127.0.0.1", port: gatewayPort, path, headers: { connection: "Upgrade", upgrade: "websocket", ...headers } });
        req.on("upgrade", (_, socket, head) => {
          socket.on("error", () => {});
          const done = (text: string) => {
            socket.destroy();
            resolve(text);
          };
          if (head.length) done(head.toString());
          else socket.once("data", (data) => done(data.toString()));
        });
        req.on("error", () => resolve(null));
        req.end();
      });

    expect(await connect("/_next/hmr?id=1", { cookie, origin: `http://127.0.0.1:${gatewayPort}` })).toBe("hello");
    expect(seen[0].origin).toBeUndefined();
    expect(verifyGatewayHeader(String(seen[0][PHONE_GATEWAY_HEADER]))).toBe(true);

    expect(await connect("/_next/hmr?id=1", {})).toBeNull();
    expect(await connect("/_next/hmr?id=1", { cookie, origin: "https://evil.example" })).toBeNull();
    expect(await connect("/api/data/restore", { cookie })).toBeNull();
    expect(seen).toHaveLength(1);
  });
});
