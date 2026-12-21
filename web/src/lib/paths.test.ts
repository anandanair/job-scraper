import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getEnvFilePaths } from "./env";
import {
  getDataDir,
  getDefaultAppDataDir,
  getLegacyAppDataDir,
  getPackagedMode,
  getRuntimeRoot,
  isPackagedRuntime,
  migrateLegacyEnvIfNeeded,
} from "./paths";

const ENV_KEYS = [
  "SHORTLISTED_PACKAGED",
  "SHORTLISTED_DATA_DIR",
  "SHORTLISTED_RUNTIME_DIR",
  "JOBTRACK_PACKAGED",
  "JOBTRACK_DATA_DIR",
  "JOBTRACK_RUNTIME_DIR",
];
const SAVED_ENV = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

function clearAppEnv() {
  for (const k of ENV_KEYS) delete process.env[k];
}

beforeEach(clearAppEnv);

afterEach(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("paths & packaged runtime resolution", () => {
  it("defaults to unpackaged dev mode when markers are absent", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jt-paths-dev-"));
    try {
      expect(getPackagedMode(tmp)).toBeNull();
      expect(isPackagedRuntime(tmp)).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it.each([".shortlisted-portable", ".jobtrack-portable"])("detects portable mode from the %s marker", (marker) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sl-paths-port-"));
    try {
      fs.writeFileSync(path.join(tmp, marker), '{"version":"1.0.0"}', "utf-8");
      process.env.SHORTLISTED_RUNTIME_DIR = tmp;

      expect(getRuntimeRoot()).toBe(tmp);
      expect(getPackagedMode()).toBe("portable");
      expect(isPackagedRuntime()).toBe(true);
      expect(getDataDir()).toBe(getDefaultAppDataDir());
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("names the app data folder Shortlisted, and the pre-rename one JobTrack", () => {
    const current = path.basename(getDefaultAppDataDir()).toLowerCase();
    const legacy = path.basename(getLegacyAppDataDir()).toLowerCase();
    expect(current).toBe("shortlisted");
    expect(legacy).toBe("jobtrack");
    expect(path.dirname(getDefaultAppDataDir())).toBe(path.dirname(getLegacyAppDataDir()));
  });

  it("still reads the pre-rename JOBTRACK_* variables", () => {
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "sl-legacy-env-"));
    try {
      process.env.JOBTRACK_PACKAGED = "portable";
      process.env.JOBTRACK_DATA_DIR = tmpData;
      expect(getPackagedMode()).toBe("portable");
      expect(getDataDir()).toBe(path.resolve(tmpData));

      process.env.SHORTLISTED_DATA_DIR = path.join(tmpData, "new");
      expect(getDataDir()).toBe(path.resolve(tmpData, "new"));
    } finally {
      fs.rmSync(tmpData, { recursive: true, force: true });
    }
  });

  it("routes env files to SHORTLISTED_DATA_DIR when packaged", () => {
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "jt-data-"));
    try {
      process.env.SHORTLISTED_PACKAGED = "electron";
      process.env.SHORTLISTED_DATA_DIR = tmpData;

      expect(getPackagedMode()).toBe("electron");
      const { webEnvPath, rootEnvPath } = getEnvFilePaths();
      expect(webEnvPath).toBe(path.join(tmpData, ".env.local"));
      expect(rootEnvPath).toBe(path.join(tmpData, ".env"));
    } finally {
      fs.rmSync(tmpData, { recursive: true, force: true });
    }
  });

  it("migrates legacy .env.local once without overwriting existing target", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jt-migrate-"));
    const legacyDir = path.join(tmpRoot, "legacy", "web");
    const dataDir = path.join(tmpRoot, "appdata");
    try {
      fs.mkdirSync(legacyDir, { recursive: true });
      const legacyEnv = path.join(legacyDir, ".env.local");
      fs.writeFileSync(
        legacyEnv,
        'NEXT_PUBLIC_SUPABASE_URL="https://abc.supabase.co"\nSUPABASE_SERVICE_ROLE_KEY="secret"\n',
        "utf-8"
      );

      process.env.SHORTLISTED_PACKAGED = "portable";
      process.env.SHORTLISTED_DATA_DIR = dataDir;
      process.env.SHORTLISTED_RUNTIME_DIR = path.join(tmpRoot, "legacy");

      const first = migrateLegacyEnvIfNeeded([legacyEnv]);
      expect(first.migrated).toBe(true);
      expect(fs.readFileSync(path.join(dataDir, ".env.local"), "utf-8")).toContain("https://abc.supabase.co");

      // Modify target and ensure second migration does not overwrite
      fs.writeFileSync(path.join(dataDir, ".env.local"), "KEEP_NEW=1\n", "utf-8");
      const second = migrateLegacyEnvIfNeeded([legacyEnv]);
      expect(second.migrated).toBe(false);
      expect(fs.readFileSync(path.join(dataDir, ".env.local"), "utf-8")).toBe("KEEP_NEW=1\n");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
