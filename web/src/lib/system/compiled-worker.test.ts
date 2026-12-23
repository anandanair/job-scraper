import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let webDir: string;

const touch = (rel: string, mtimeSec: number) => {
  const full = path.join(webDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, "x");
  fs.utimesSync(full, mtimeSec, mtimeSec);
  return full;
};

describe("shouldUseCompiledWorker", () => {
  beforeEach(() => {
    vi.resetModules();
    webDir = fs.mkdtempSync(path.join(os.tmpdir(), "workers-"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(webDir, { recursive: true, force: true });
  });

  it("uses tsx in a checkout when the compiled worker is older than the code", async () => {
    vi.stubEnv("SHORTLISTED_PACKAGED", "");
    const compiled = touch("dist-workers/scrape-jobs.cjs", 1_000);
    touch("src/lib/sightings/recorder.ts", 2_000);
    const { shouldUseCompiledWorker } = await import("./compiled-worker");
    expect(shouldUseCompiledWorker(compiled, webDir, true)).toBe(false);
    // ...but falls back to the compiled worker when tsx isn't installed.
    expect(shouldUseCompiledWorker(compiled, webDir, false)).toBe(true);
  });

  it("uses the compiled worker when it's newer than the code, or in packaged installs", async () => {
    vi.stubEnv("SHORTLISTED_PACKAGED", "");
    const compiled = touch("dist-workers/scrape-jobs.cjs", 3_000);
    touch("scripts/scrape-jobs.ts", 2_000);
    const { shouldUseCompiledWorker } = await import("./compiled-worker");
    expect(shouldUseCompiledWorker(compiled, webDir, true)).toBe(true);
    expect(shouldUseCompiledWorker(path.join(webDir, "dist-workers/missing.cjs"), webDir, true)).toBe(false);
  });

  it("always uses the compiled worker when packaged", async () => {
    vi.stubEnv("SHORTLISTED_PACKAGED", "portable");
    const compiled = touch("dist-workers/scrape-jobs.cjs", 1_000);
    touch("src/app.ts", 9_000);
    const { shouldUseCompiledWorker } = await import("./compiled-worker");
    expect(shouldUseCompiledWorker(compiled, webDir, true)).toBe(true);
  });
});
