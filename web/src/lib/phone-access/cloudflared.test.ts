import { describe, expect, it } from "vitest";
import {
  extractExpectedSha256,
  extractTryCloudflareUrl,
  isTunnelConnectionRegistered,
  resolveCloudflaredAsset,
} from "./cloudflared";

describe("cloudflared helpers", () => {
  it("maps supported OS/arch targets to official release asset names", () => {
    expect(resolveCloudflaredAsset("win32", "x64")?.assetName).toBe("cloudflared-windows-amd64.exe");
    expect(resolveCloudflaredAsset("darwin", "arm64")?.assetName).toBe("cloudflared-darwin-arm64.tgz");
    expect(resolveCloudflaredAsset("darwin", "x64")?.assetName).toBe("cloudflared-darwin-amd64.tgz");
    expect(resolveCloudflaredAsset("linux", "x64")?.assetName).toBe("cloudflared-linux-amd64");
    expect(resolveCloudflaredAsset("linux", "arm64")?.assetName).toBe("cloudflared-linux-arm64");
    expect(resolveCloudflaredAsset("freebsd", "x64")).toBeNull();
  });

  it("extracts SHA-256 from asset.digest or release body and fails closed when missing", () => {
    const hash = "a".repeat(64);
    expect(
      extractExpectedSha256({ digest: `sha256:${hash}` }, "", "cloudflared-windows-amd64.exe")
    ).toBe(hash);

    expect(
      extractExpectedSha256(
        { digest: null },
        `cloudflared-windows-amd64.exe: ${hash}\n`,
        "cloudflared-windows-amd64.exe"
      )
    ).toBe(hash);

    expect(extractExpectedSha256({}, "no checksums here", "cloudflared-windows-amd64.exe")).toBeNull();
  });

  it("extracts trycloudflare.com URLs and registered connection markers from stderr", () => {
    const line = "2026-12-22T14:00:00Z INF |  https://gentle-river-cloud-test.trycloudflare.com  |";
    expect(extractTryCloudflareUrl(line)).toBe("https://gentle-river-cloud-test.trycloudflare.com");
    expect(extractTryCloudflareUrl("starting tunnel...")).toBeNull();
    expect(
      isTunnelConnectionRegistered("2026-12-22T14:00:02Z INF Registered tunnel connection connIndex=0")
    ).toBe(true);
    expect(isTunnelConnectionRegistered("Opening tunnel...")).toBe(false);
  });
});
