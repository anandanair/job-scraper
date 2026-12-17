import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { getEnvFilePaths } from "./env";
import {
  getDataDir,
  getDefaultAppDataDir,
  getPackagedMode,
  getRuntimeRoot,
  isPackagedRuntime,
  migrateLegacyEnvIfNeeded,
} from "./paths";

const SAVED_ENV = {
  JOBTRACK_PACKAGED: process.env.JOBTRACK_PACKAGED,
  JOBTRACK_DATA_DIR: process.env.JOBTRACK_DATA_DIR,
  JOBTRACK_RUNTIME_DIR: process.env.JOBTRACK_RUNTIME_DIR,
};

afterEach(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("paths & packaged runtime resolution", () => {
  it("defaults to unpackaged dev mode when markers are absent", () => {
    delete process.env.JOBTRACK_PACKAGED;
    delete process.env.JOBTRACK_DATA_DIR;
    delete process.env.JOBTRACK_RUNTIME_DIR;

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jt-paths-dev-"));
    try {
      expect(getPackagedMode(tmp)).toBeNull();
      expect(isPackagedRuntime(tmp)).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects portable mode from .jobtrack-portable marker", () => {
    delete process.env.JOBTRACK_PACKAGED;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jt-paths-port-"));
    try {
      fs.writeFileSync(path.join(tmp, ".jobtrack-portable"), '{"version":"1.0.0"}', "utf-8");
      process.env.JOBTRACK_RUNTIME_DIR = tmp;

      expect(getRuntimeRoot()).toBe(tmp);
      expect(getPackagedMode()).toBe("portable");
      expect(isPackagedRuntime()).toBe(true);
      expect(getDataDir()).toBe(getDefaultAppDataDir());
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("routes env files to JOBTRACK_DATA_DIR when packaged", () => {
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "jt-data-"));
    try {
      process.env.JOBTRACK_PACKAGED = "electron";
      process.env.JOBTRACK_DATA_DIR = tmpData;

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

      process.env.JOBTRACK_PACKAGED = "portable";
      process.env.JOBTRACK_DATA_DIR = dataDir;
      process.env.JOBTRACK_RUNTIME_DIR = path.join(tmpRoot, "legacy");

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
