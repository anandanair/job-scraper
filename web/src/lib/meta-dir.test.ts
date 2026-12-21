import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getMetaDir, hasLiveDbHost, migrateMetaDir, migrateMetaDirAtStartup, newestMetaFile } from "./meta-dir";

let dataDir: string;
const legacy = () => path.join(dataDir, ".jobtrack");
const current = () => path.join(dataDir, ".shortlisted");

function write(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf-8");
}

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-meta-"));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("meta dir migration (.jobtrack → .shortlisted)", () => {
  it("uses the new folder when there is no old one", () => {
    expect(migrateMetaDir(dataDir)).toBe(current());
    expect(fs.existsSync(legacy())).toBe(false);
  });

  it("moves the old folder over in one piece", () => {
    write(path.join(legacy(), "db", "PG_VERSION"), "17");
    write(path.join(legacy(), "scheduler.log"), "old log");

    expect(migrateMetaDir(dataDir)).toBe(current());
    expect(fs.existsSync(legacy())).toBe(false);
    expect(fs.readFileSync(path.join(current(), "db", "PG_VERSION"), "utf-8")).toBe("17");
    expect(fs.readFileSync(path.join(current(), "scheduler.log"), "utf-8")).toBe("old log");
  });

  it("merges into an existing new folder without overwriting anything", () => {
    write(path.join(legacy(), "db", "PG_VERSION"), "17");
    write(path.join(legacy(), "update-status.json"), "old status");
    write(path.join(current(), "update-status.json"), "new status");

    expect(migrateMetaDir(dataDir)).toBe(current());
    expect(fs.readFileSync(path.join(current(), "update-status.json"), "utf-8")).toBe("new status");
    expect(fs.readFileSync(path.join(current(), "db", "PG_VERSION"), "utf-8")).toBe("17");
    // The old copy of the clashing file is left alone, so the old folder stays.
    expect(fs.readFileSync(path.join(legacy(), "update-status.json"), "utf-8")).toBe("old status");
  });

  it("removes the old folder once everything has moved", () => {
    write(path.join(current(), "a.log"), "a");
    write(path.join(legacy(), "b.log"), "b");
    expect(migrateMetaDir(dataDir)).toBe(current());
    expect(fs.existsSync(legacy())).toBe(false);
    expect(fs.readFileSync(path.join(current(), "b.log"), "utf-8")).toBe("b");
  });

  it("keeps using the old folder while its database host is still running", async () => {
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
    try {
      await new Promise<void>((resolve) => child.once("spawn", () => resolve()));
      write(path.join(legacy(), "db", "PG_VERSION"), "17");
      write(path.join(legacy(), "db-host.json"), JSON.stringify({ pid: child.pid }));

      expect(hasLiveDbHost(legacy())).toBe(true);
      expect(migrateMetaDir(dataDir)).toBe(legacy());
      expect(fs.existsSync(current())).toBe(false);
    } finally {
      child.kill();
      await new Promise((resolve) => child.once("exit", resolve));
    }
    // Once the host is gone, the next app start moves it.
    expect(migrateMetaDirAtStartup(dataDir)).toBe(current());
  });

  it("only resolves the folder in background processes, never moves it", () => {
    expect(getMetaDir(dataDir)).toBe(current());

    write(path.join(legacy(), "scheduler.log"), "old log");
    expect(getMetaDir(dataDir)).toBe(legacy());
    expect(fs.existsSync(legacy())).toBe(true);

    // The folder holding the database wins over a new folder with only logs in it.
    write(path.join(legacy(), "db", "PG_VERSION"), "17");
    write(path.join(current(), "update-status.json"), "{}");
    expect(getMetaDir(dataDir)).toBe(legacy());

    expect(migrateMetaDirAtStartup(dataDir)).toBe(current());
    expect(getMetaDir(dataDir)).toBe(current());
  });

  it("ignores a db-host.json whose process is gone", () => {
    write(path.join(legacy(), "db-host.json"), JSON.stringify({ pid: 2 ** 22 + 12345 }));
    expect(hasLiveDbHost(legacy())).toBe(false);
  });

  it("picks the copy of a file changed last", () => {
    expect(newestMetaFile(dataDir, "last-update.log")).toBeNull();
    write(path.join(current(), "last-update.log"), "new");
    expect(newestMetaFile(dataDir, "last-update.log")).toBe(path.join(current(), "last-update.log"));

    write(path.join(legacy(), "last-update.log"), "written by the old updater");
    const later = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(legacy(), "last-update.log"), later, later);
    expect(newestMetaFile(dataDir, "last-update.log")).toBe(path.join(legacy(), "last-update.log"));
  });
});
