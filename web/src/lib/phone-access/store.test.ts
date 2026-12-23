import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  addPairedDevice,
  authenticateDeviceToken,
  DEVICE_SESSION_TTL_MS,
  getPhoneAccessConfigPath,
  loadPhoneAccessConfig,
  removeDevicesVia,
  renamePairedDevice,
  revokePairedDevice,
  setTailscaleHost,
} from "./store";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-phone-store-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("phone-access store", () => {
  it("stores only SHA-256 token hashes on disk and authenticates valid tokens", () => {
    const dir = makeTempDir();
    const { device, rawToken } = addPairedDevice({ name: "My iPhone", via: "wifi" }, dir);

    const diskText = fs.readFileSync(getPhoneAccessConfigPath(dir), "utf8");
    expect(diskText).not.toContain(rawToken);
    expect(diskText).toContain(device.tokenHash);

    const authed = authenticateDeviceToken(rawToken, dir);
    expect(authed?.id).toBe(device.id);
    expect(authenticateDeviceToken("wrong-token-value-123456", dir)).toBeNull();
  });

  it("refreshes sliding expiry after an hour and rejects expired devices", () => {
    const dir = makeTempDir();
    const start = Date.now() - 2 * 60 * 60 * 1000;
    const { device, rawToken } = addPairedDevice({ name: "Pixel", via: "anywhere", now: start }, dir);

    const renewed = authenticateDeviceToken(rawToken, dir, start + 2 * 60 * 60 * 1000);
    expect(renewed).not.toBeNull();
    expect(Date.parse(renewed!.expiresAt)).toBeGreaterThan(Date.parse(device.expiresAt));

    const wayLater = Date.parse(renewed!.expiresAt) + DEVICE_SESSION_TTL_MS;
    expect(authenticateDeviceToken(rawToken, dir, wayLater)).toBeNull();
    expect(loadPhoneAccessConfig(dir).devices).toHaveLength(0);
  });

  it("renames and immediately revokes paired devices", () => {
    const dir = makeTempDir();
    const { device, rawToken } = addPairedDevice({ name: "Phone", via: "wifi" }, dir);
    expect(renamePairedDevice(device.id, "Work Phone", dir)?.name).toBe("Work Phone");
    expect(revokePairedDevice(device.id, dir)).toBe(true);
    expect(authenticateDeviceToken(rawToken, dir)).toBeNull();
  });

  it("validates and saves the Tailscale address", () => {
    const dir = makeTempDir();
    expect(setTailscaleHost("Laptop.Tail1.ts.net.", dir)).toBe("laptop.tail1.ts.net");
    expect(loadPhoneAccessConfig(dir).tailscaleHost).toBe("laptop.tail1.ts.net");
    expect(() => setTailscaleHost("https://bad.ts.net", dir)).toThrow();
    setTailscaleHost(null, dir);
    expect(loadPhoneAccessConfig(dir).tailscaleHost).toBeNull();
  });

  it("forgets only the phones paired through a closed Anywhere link", () => {
    const dir = makeTempDir();
    addPairedDevice({ name: "Away", via: "anywhere" }, dir);
    addPairedDevice({ name: "Home", via: "wifi" }, dir);
    addPairedDevice({ name: "Tail", via: "tailscale" }, dir);
    expect(removeDevicesVia("anywhere", dir)).toBe(1);
    expect(loadPhoneAccessConfig(dir).devices.map((d) => d.name)).toEqual(["Home", "Tail"]);
  });
});
