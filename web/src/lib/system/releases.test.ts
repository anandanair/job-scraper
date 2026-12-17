import { describe, expect, it } from "vitest";
import {
  compareSemver,
  findPortableAsset,
  getPortableAssetName,
} from "./releases";

describe("releases helpers", () => {
  it("resolves expected portable asset filenames per OS/arch", () => {
    expect(getPortableAssetName("win32", "x64")).toBe(
      "JobTrack-portable-win-x64.zip"
    );
    expect(getPortableAssetName("darwin", "arm64")).toBe(
      "JobTrack-portable-mac-arm64.zip"
    );
    expect(getPortableAssetName("darwin", "x64")).toBe(
      "JobTrack-portable-mac-x64.zip"
    );
    expect(getPortableAssetName("linux", "x64")).toBeNull();
  });

  it("matches portable asset from GitHub Release assets", () => {
    const assets = [
      {
        name: "JobTrack-portable-win-x64.zip",
        downloadUrl: "https://example.com/win.zip",
        size: 123,
      },
      {
        name: "JobTrack-portable-mac-arm64.zip",
        downloadUrl: "https://example.com/mac.zip",
        size: 456,
      },
    ];
    expect(findPortableAsset(assets, "win32", "x64")?.downloadUrl).toBe(
      "https://example.com/win.zip"
    );
    expect(findPortableAsset(assets, "darwin", "arm64")?.downloadUrl).toBe(
      "https://example.com/mac.zip"
    );
    expect(findPortableAsset(assets, "darwin", "x64")).toBeNull();
  });

  it("compares semantic versions accurately", () => {
    expect(compareSemver("v2.4.0", "2.3.1")).toBe(1);
    expect(compareSemver("2.3.1", "v2.3.1")).toBe(0);
    expect(compareSemver("2.3.0", "2.3.1")).toBe(-1);
  });
});
