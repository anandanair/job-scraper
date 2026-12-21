import fs from "fs";
import path from "path";
import vm from "vm";
import { describe, expect, it } from "vitest";
import { LEGACY_STORAGE_KEYS, STORAGE_MIGRATION_SCRIPT } from "./storage-migration";
import { PALETTE_STORAGE_KEY } from "./theme/palettes";
import { SKIPPED_KEY, SNOOZE_KEY, TOASTED_KEY, WHATS_NEW_SEEN_KEY } from "./app-update-client";
import { FIRST_RUN_SINCE_KEY, RESUME_REVIEW_PENDING_KEY } from "./setup/firstRun";
import { NOTIFIED_KEY } from "./setup/firstRunNotify";

function fakeStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

function runScript(storage: ReturnType<typeof fakeStorage>) {
  vm.runInNewContext(STORAGE_MIGRATION_SCRIPT, { window: { localStorage: storage } });
}

describe("browser storage key migration", () => {
  it("maps every old key to the name the app reads now", () => {
    const tailorStudio = fs.readFileSync(
      path.join(__dirname, "..", "components", "jobs", "TailoredResumeStudio.tsx"),
      "utf-8",
    );
    const editorKey = /const EDITOR_OPEN_KEY = "([^"]+)"/.exec(tailorStudio)?.[1];

    expect(new Set(Object.values(LEGACY_STORAGE_KEYS))).toEqual(
      new Set([
        PALETTE_STORAGE_KEY,
        SKIPPED_KEY,
        SNOOZE_KEY,
        TOASTED_KEY,
        WHATS_NEW_SEEN_KEY,
        FIRST_RUN_SINCE_KEY,
        RESUME_REVIEW_PENDING_KEY,
        NOTIFIED_KEY,
        editorKey,
      ]),
    );
    for (const [oldKey, newKey] of Object.entries(LEGACY_STORAGE_KEYS)) {
      expect(oldKey.startsWith("jobtrack")).toBe(true);
      expect(newKey).toBe(oldKey.replace(/^jobtrack/, "shortlisted"));
    }
  });

  it("copies old values to the new keys and removes the old ones", () => {
    const storage = fakeStorage({ "jobtrack-palette": "berry", jobtrack_skipped_version: "3.3.0", other: "x" });
    runScript(storage);
    expect(Object.fromEntries(storage.data)).toEqual({
      "shortlisted-palette": "berry",
      shortlisted_skipped_version: "3.3.0",
      other: "x",
    });
  });

  it("keeps a value already saved under the new key", () => {
    const storage = fakeStorage({ "jobtrack-palette": "berry", "shortlisted-palette": "lagoon" });
    runScript(storage);
    expect(Object.fromEntries(storage.data)).toEqual({ "shortlisted-palette": "lagoon" });
  });

  it("does nothing when storage is unavailable", () => {
    expect(() =>
      vm.runInNewContext(STORAGE_MIGRATION_SCRIPT, {
        window: {
          get localStorage() {
            throw new Error("blocked");
          },
        },
      }),
    ).not.toThrow();
  });
});
