import { describe, expect, it } from "vitest";
import {
  compareSemver,
  findPortableAsset,
  getDesktopUpdateAssetNames,
  getPortableAssetNames,
  releaseHasUpdateFiles,
} from "./releases";

const asset = (name: string) => ({ name, downloadUrl: `https://example.com/${name}`, size: 1 });

describe("releases helpers", () => {
  it("resolves expected portable asset filenames per OS/arch, new name first", () => {
    expect(getPortableAssetNames("win32", "x64")).toEqual([
      "Shortlisted-portable-win-x64.zip",
      "JobTrack-portable-win-x64.zip",
    ]);
    expect(getPortableAssetNames("darwin", "arm64")).toEqual([
      "Shortlisted-portable-mac-arm64.zip",
      "JobTrack-portable-mac-arm64.zip",
    ]);
    expect(getPortableAssetNames("darwin", "x64")).toEqual([
      "Shortlisted-portable-mac-x64.zip",
      "JobTrack-portable-mac-x64.zip",
    ]);
    expect(getPortableAssetNames("linux", "x64")).toEqual([]);
  });

  it("matches the portable asset from GitHub Release assets", () => {
    const assets = [
      { name: "Shortlisted-portable-win-x64.zip", downloadUrl: "https://example.com/win.zip", size: 123 },
      { name: "JobTrack-portable-win-x64.zip", downloadUrl: "https://example.com/win-legacy.zip", size: 123 },
      { name: "JobTrack-portable-mac-arm64.zip", downloadUrl: "https://example.com/mac.zip", size: 456 },
    ];
    // The new name wins when a release has both.
    expect(findPortableAsset(assets, "win32", "x64")?.downloadUrl).toBe("https://example.com/win.zip");
    // Releases from before the rename only have the JobTrack name.
    expect(findPortableAsset(assets, "darwin", "arm64")?.downloadUrl).toBe("https://example.com/mac.zip");
    expect(findPortableAsset(assets, "darwin", "x64")).toBeNull();
  });

  it("compares semantic versions accurately", () => {
    expect(compareSemver("v2.4.0", "2.3.1")).toBe(1);
    expect(compareSemver("2.3.1", "v2.3.1")).toBe(0);
    expect(compareSemver("2.3.0", "2.3.1")).toBe(-1);
  });

  it("names the desktop updater files per OS/arch", () => {
    expect(getDesktopUpdateAssetNames("v3.6.0", "win32", "x64")).toEqual([
      "latest.yml",
      "Shortlisted-Setup-3.6.0.exe",
    ]);
    expect(getDesktopUpdateAssetNames("3.6.0", "darwin", "arm64")).toEqual([
      "latest-mac.yml",
      "Shortlisted-3.6.0-arm64.zip",
    ]);
    expect(getDesktopUpdateAssetNames("3.6.0", "linux", "x64")).toEqual([]);
  });

  it("offers a desktop update only once its updater files are on the release", () => {
    const uploading = { version: "3.6.0", assets: [asset("Shortlisted-Setup-3.6.0.exe")] };
    expect(releaseHasUpdateFiles(uploading, "electron", "win32", "x64")).toBe(false);

    const windowsReady = {
      version: "3.6.0",
      assets: [asset("Shortlisted-Setup-3.6.0.exe"), asset("latest.yml")],
    };
    expect(releaseHasUpdateFiles(windowsReady, "electron", "win32", "x64")).toBe(true);
    // The Mac files are built separately and may still be missing.
    expect(releaseHasUpdateFiles(windowsReady, "electron", "darwin", "arm64")).toBe(false);
  });

  it("offers a portable update only once its zip is on the release", () => {
    const release = { version: "3.6.0", assets: [asset("Shortlisted-portable-win-x64.zip")] };
    expect(releaseHasUpdateFiles(release, "portable", "win32", "x64")).toBe(true);
    expect(releaseHasUpdateFiles(release, "portable", "darwin", "x64")).toBe(false);
  });

  it("never holds back git and ZIP installs, which update from the source archive", () => {
    const empty = { version: "3.6.0", assets: [] };
    expect(releaseHasUpdateFiles(empty, "git", "win32", "x64")).toBe(true);
    expect(releaseHasUpdateFiles(empty, "archive", "darwin", "arm64")).toBe(true);
  });
});
