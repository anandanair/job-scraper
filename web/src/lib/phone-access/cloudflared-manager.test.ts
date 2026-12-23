import { spawn, type ChildProcess } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let dir = "";
vi.mock("@/lib/meta-dir", () => ({ getMetaDir: () => dir }));

import { cleanupStaleCloudflared, CloudflaredManager, resolveCloudflaredAsset } from "./cloudflared";

let other: ChildProcess | null = null;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-cloudflared-"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  other?.kill();
  other = null;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("cleanupStaleCloudflared", () => {
  it("leaves another program that now has the saved PID running", async () => {
    other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"]);
    let exited = false;
    other.once("exit", () => (exited = true));
    const pidFile = path.join(dir, "cloudflared.pid");
    fs.writeFileSync(pidFile, String(other.pid));

    await cleanupStaleCloudflared(dir);
    await new Promise((r) => setTimeout(r, 200));

    expect(exited).toBe(false);
    expect(fs.existsSync(pidFile)).toBe(false);
  });
});

describe.skipIf(!resolveCloudflaredAsset())("CloudflaredManager.stop", () => {
  it("cancels a download so the link can't open by itself afterwards", async () => {
    const payload = Buffer.from("helper");
    const digest = crypto.createHash("sha256").update(payload).digest("hex");
    let finishDownload = () => {};
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("api.github.com")) {
        return Response.json({
          assets: [
            {
              name: resolveCloudflaredAsset()!.assetName,
              browser_download_url: "https://download.invalid/helper",
              digest: `sha256:${digest}`,
            },
          ],
        });
      }
      return new Response(
        new ReadableStream({
          start(controller) {
            finishDownload = () => {
              try {
                controller.enqueue(payload);
                controller.close();
              } catch {
                // Already cancelled, as it should be.
              }
            };
          },
        })
      );
    });

    const manager = new CloudflaredManager();
    const started = manager.start(1);
    await vi.waitFor(() => expect(fs.readdirSync(path.join(dir, "bin"))).toHaveLength(1), 6000);
    expect(manager.getState().phase).toBe("downloading");

    await manager.stop();
    finishDownload();
    await started;

    expect(manager.getState()).toMatchObject({ phase: "off", error: null, binaryInstalled: false });
    expect(fs.readdirSync(path.join(dir, "bin"))).toHaveLength(0);
  });
});
