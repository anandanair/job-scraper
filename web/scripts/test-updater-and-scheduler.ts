import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import { spawnSync } from "child_process";
import { pathToFileURL } from "url";

import { compareSemver, parseReleaseMarkdown } from "../src/lib/system/releases";
import {
  buildLinuxCronLine,
  buildMacOsLaunchdPlist,
  buildWindowsVbsScript,
} from "../src/lib/system/local-scheduler";

async function run() {
  console.log("=== Testing Semver Comparison ===");
  assert.strictEqual(compareSemver("v2.2.0", "2.1.0"), 1);
  assert.strictEqual(compareSemver("2.1.0", "v2.1.0"), 0);
  assert.strictEqual(compareSemver("2.1.0", "2.2.0"), -1);
  assert.strictEqual(compareSemver("2.10.0", "2.2.0"), 1);
  assert.strictEqual(compareSemver("2.1.1", "2.1.0"), 1);
  console.log("  OK: compareSemver passed");

  console.log("=== Testing Release Markdown Parsing ===");
  const sampleBody = `
### Highlights
- **Local OS Scheduling**: Zero-GitHub background automation.
- **What's New Modal**: Safe 1-click updates.

### Fixed
- Fixed ZIP installs skipping updates in start.bat.
- Fixed port 3000 collision on relaunch.

### Database Migrations
- \`20261206_03_automation_mode_and_fork_metadata\`
`;
  const parsed = parseReleaseMarkdown(sampleBody);
  assert.strictEqual(parsed.highlights.length, 2);
  assert.strictEqual(parsed.fixes.length, 2);
  assert.strictEqual(parsed.migrations.length, 1);
  assert(parsed.highlights[0].includes("Local OS Scheduling"));
  assert(parsed.fixes[0].includes("ZIP installs"));
  console.log("  OK: parseReleaseMarkdown passed");

  console.log("=== Testing Updater Overlay Preservation ===");
  const repoRoot = path.resolve(process.cwd(), "..");
  const updaterUrl = pathToFileURL(path.join(repoRoot, "scripts", "updater.mjs")).href;
  const updaterMod = await import(updaterUrl);

  assert.strictEqual(updaterMod.isPreservedPath("web/.env.local"), true);
  assert.strictEqual(updaterMod.isPreservedPath("resume.pdf"), true);
  assert.strictEqual(updaterMod.isPreservedPath("web/node_modules/next/package.json"), true);
  assert.strictEqual(updaterMod.isPreservedPath("web/.next/BUILD_ID"), true);
  assert.strictEqual(updaterMod.isPreservedPath("package.json"), false);
  assert.strictEqual(updaterMod.isPreservedPath("web/src/app/page.tsx"), false);
  assert.strictEqual(updaterMod.isPreservedPath(".shortlisted/db/PG_VERSION"), true);
  assert.strictEqual(updaterMod.isPreservedPath(".jobtrack/db/PG_VERSION"), true);
  assert.deepStrictEqual(updaterMod.expectedPortableAssetNames("win32", "x64"), [
    "Shortlisted-portable-win-x64.zip",
    "JobTrack-portable-win-x64.zip",
  ]);
  assert.deepStrictEqual(updaterMod.expectedPortableAssetNames("linux", "x64"), []);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-updater-test-"));
  try {
    const srcDir = path.join(tmpRoot, "src");
    const destDir = path.join(tmpRoot, "dest");
    fs.mkdirSync(path.join(srcDir, "web", "src"), { recursive: true });
    fs.mkdirSync(path.join(destDir, "web", "src"), { recursive: true });

    // User files that MUST NOT be overwritten
    fs.writeFileSync(path.join(destDir, "web", ".env.local"), "SECRET=keep_me", "utf-8");
    fs.writeFileSync(path.join(destDir, "resume.pdf"), "PDF_USER_DATA", "utf-8");
    // Incoming release tries to include .env.local or old code
    fs.writeFileSync(path.join(srcDir, "web", ".env.local"), "SECRET=overwrite_attempt", "utf-8");
    fs.writeFileSync(path.join(srcDir, "package.json"), '{"version":"2.2.0"}', "utf-8");
    fs.writeFileSync(path.join(srcDir, "web", "src", "newfile.ts"), "export const ok = true;", "utf-8");

    updaterMod.overlayExtractedFiles(srcDir, destDir);

    assert.strictEqual(
      fs.readFileSync(path.join(destDir, "web", ".env.local"), "utf-8"),
      "SECRET=keep_me"
    );
    assert.strictEqual(
      fs.readFileSync(path.join(destDir, "resume.pdf"), "utf-8"),
      "PDF_USER_DATA"
    );
    assert.strictEqual(
      fs.readFileSync(path.join(destDir, "package.json"), "utf-8"),
      '{"version":"2.2.0"}'
    );
    assert.strictEqual(
      fs.readFileSync(path.join(destDir, "web", "src", "newfile.ts"), "utf-8"),
      "export const ok = true;"
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
  console.log("  OK: updater overlay preservation passed");

  console.log("=== Testing OS Scheduler Template Builders ===");
  const vbs = buildWindowsVbsScript("C:\\Users\\Test\\Shortlisted\\web", "C:\\Users\\Test\\Shortlisted\\.shortlisted\\scheduler.log");
  assert(vbs.includes("WScript.Shell"));
  assert(vbs.includes("npm run pipeline"));
  assert(vbs.includes(", 0, False"));

  const plist = buildMacOsLaunchdPlist("/Users/test/Shortlisted/web", "/Users/test/Shortlisted/.shortlisted/scheduler.log", "/opt/homebrew/bin");
  assert(plist.includes("com.shortlisted.pipeline"));
  assert(plist.includes("&amp;&amp;"));
  assert(plist.includes("<integer>3600</integer>"));

  const cron = buildLinuxCronLine("/home/test/Shortlisted/web", "/home/test/Shortlisted/.shortlisted/scheduler.log", "/usr/local/bin");
  assert(cron.includes("15 * * * *"));
  assert(cron.includes("# Shortlisted-Hourly-Pipeline"));

  const compiledVbs = buildWindowsVbsScript(
    "C:\\Shortlisted\\app\\web",
    "C:\\AppData\\Shortlisted\\.shortlisted\\scheduler.log",
    '"C:\\Shortlisted\\runtime\\node.exe" "C:\\Shortlisted\\app\\web\\dist-workers\\run-scheduled-pipeline.cjs"',
    { SHORTLISTED_PACKAGED: "portable", SHORTLISTED_DATA_DIR: "C:\\AppData\\Shortlisted" }
  );
  assert(compiledVbs.includes("run-scheduled-pipeline.cjs"));
  assert(compiledVbs.includes("SHORTLISTED_PACKAGED=portable"));
  console.log("  OK: OS scheduler template builders passed");

  console.log("=== Testing Portable Snapshot Apply & Rollback ===");
  const portTmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-portable-snap-"));
  try {
    const portableRoot = path.join(portTmp, "install");
    const dataDir = path.join(portTmp, "appdata");
    const incomingRoot = path.join(portTmp, "incoming");
    fs.mkdirSync(path.join(portableRoot, "app", "web"), { recursive: true });
    fs.mkdirSync(path.join(incomingRoot, "app", "web"), { recursive: true });
    fs.writeFileSync(path.join(portableRoot, "app", "web", "server.js"), "old-server", "utf-8");
    fs.writeFileSync(path.join(incomingRoot, "app", "web", "server.js"), "new-server", "utf-8");
    for (const name of ["Shortlisted.bat", "JobTrack.bat", ".shortlisted-portable", ".jobtrack-portable"]) {
      fs.writeFileSync(path.join(incomingRoot, name), `new ${name}`, "utf-8");
    }

    const snap = updaterMod.createPortableSnapshot(portableRoot, dataDir, {
      info() {},
      warn() {},
      error() {},
    });
    snap.apply(incomingRoot);
    assert.strictEqual(
      fs.readFileSync(path.join(portableRoot, "app", "web", "server.js"), "utf-8"),
      "new-server"
    );
    for (const name of ["Shortlisted.bat", "JobTrack.bat", ".shortlisted-portable", ".jobtrack-portable"]) {
      assert.strictEqual(fs.readFileSync(path.join(portableRoot, name), "utf-8"), `new ${name}`);
    }

    const restored = snap.restore();
    assert.strictEqual(restored, true);
    assert.strictEqual(
      fs.readFileSync(path.join(portableRoot, "app", "web", "server.js"), "utf-8"),
      "old-server"
    );
    assert.strictEqual(fs.existsSync(path.join(portableRoot, "Shortlisted.bat")), false);
    snap.discard();
  } finally {
    fs.rmSync(portTmp, { recursive: true, force: true });
  }
  console.log("  OK: portable snapshot apply & rollback passed");

  const quietLog = { info() {}, warn() {}, error() {} };

  console.log("=== Testing ZIP Install Snapshot Rollback ===");
  const zipTmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-zip-snap-"));
  try {
    const root = path.join(zipTmp, "install");
    const incoming = path.join(zipTmp, "incoming");
    fs.mkdirSync(path.join(root, "web", ".next"), { recursive: true });
    fs.mkdirSync(path.join(incoming, "web"), { recursive: true });
    fs.writeFileSync(path.join(root, "web", "package.json"), '{"version":"3.0.0"}');
    fs.writeFileSync(path.join(root, "a.txt"), "old");
    fs.writeFileSync(path.join(root, "web", ".next", "BUILD_ID"), "old-build");
    fs.writeFileSync(path.join(incoming, "a.txt"), "new");
    fs.writeFileSync(path.join(incoming, "b.txt"), "added");

    const snap = updaterMod.createSnapshot(root, false, quietLog);
    updaterMod.overlayExtractedFiles(incoming, root, "", (rel: string, existed: boolean) =>
      snap.beforeWrite(rel, existed)
    );
    snap.setBuildAside();
    fs.mkdirSync(path.join(root, "web", ".next"), { recursive: true });
    fs.writeFileSync(path.join(root, "web", ".next", "BUILD_ID"), "half-built");
    assert.strictEqual(fs.readFileSync(path.join(root, "a.txt"), "utf-8"), "new");

    assert.strictEqual(snap.restore(), true);
    assert.strictEqual(fs.readFileSync(path.join(root, "a.txt"), "utf-8"), "old");
    assert.strictEqual(fs.existsSync(path.join(root, "b.txt")), false);
    assert.strictEqual(fs.readFileSync(path.join(root, "web", ".next", "BUILD_ID"), "utf-8"), "old-build");
    snap.discard();
    assert.strictEqual(fs.existsSync(path.join(root, ".shortlisted", "rollback")), false);
  } finally {
    fs.rmSync(zipTmp, { recursive: true, force: true });
  }
  console.log("  OK: ZIP install snapshot rollback passed");

  console.log("=== Testing Git Install Snapshot Rollback ===");
  const gitTmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-git-snap-"));
  try {
    const git = (...args: string[]) => {
      const res = spawnSync("git", args, { cwd: gitTmp, encoding: "utf-8" });
      if (res.status !== 0) throw new Error(`git ${args.join(" ")}: ${res.stderr}`);
      return res.stdout.trim();
    };
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    fs.mkdirSync(path.join(gitTmp, "web"), { recursive: true });
    fs.writeFileSync(path.join(gitTmp, "web", "package.json"), '{"version":"3.0.0"}');
    fs.writeFileSync(path.join(gitTmp, "a.txt"), "v1");
    git("add", "-A");
    git("commit", "-q", "-m", "v1");
    const v1 = git("rev-parse", "HEAD");
    git("checkout", "-q", "-b", "up");
    fs.writeFileSync(path.join(gitTmp, "a.txt"), "v2");
    git("commit", "-q", "-am", "v2");
    git("checkout", "-q", "main");

    // Nothing applied yet: restore must not touch the working tree (keeps local edits).
    fs.writeFileSync(path.join(gitTmp, "a.txt"), "local edit");
    const untouched = updaterMod.createSnapshot(gitTmp, true, quietLog);
    assert.strictEqual(untouched.restore(), true);
    assert.strictEqual(fs.readFileSync(path.join(gitTmp, "a.txt"), "utf-8"), "local edit");
    untouched.discard();
    git("checkout", "-q", "--", "a.txt");

    const snap = updaterMod.createSnapshot(gitTmp, true, quietLog);
    snap.markCodeChanged();
    git("merge", "-q", "--ff-only", "up");
    assert.strictEqual(fs.readFileSync(path.join(gitTmp, "a.txt"), "utf-8"), "v2");
    assert.strictEqual(snap.restore(), true);
    assert.strictEqual(git("rev-parse", "HEAD"), v1);
    assert.strictEqual(git("symbolic-ref", "--short", "HEAD"), "main");
    assert.strictEqual(fs.readFileSync(path.join(gitTmp, "a.txt"), "utf-8"), "v1");
    snap.discard();
  } finally {
    fs.rmSync(gitTmp, { recursive: true, force: true });
  }
  console.log("  OK: Git install snapshot rollback passed");

  console.log("=== Testing Portable Launcher Rename Migration ===");
  const launcherMod = await import(pathToFileURL(path.join(repoRoot, "scripts", "portable-launcher.mjs")).href);
  const launchTmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-launcher-"));
  try {
    const oldData = path.join(launchTmp, "JobTrack");
    const newData = path.join(launchTmp, "Shortlisted");

    // Nothing to move: use the new folder.
    assert.strictEqual(launcherMod.migrateAppDataDir(oldData, newData), newData);

    // Old folder with user data moves over whole, even when the new folder already has logs.
    fs.mkdirSync(path.join(oldData, ".jobtrack", "db"), { recursive: true });
    fs.writeFileSync(path.join(oldData, ".env.local"), "SUPABASE_URL=x\n");
    fs.mkdirSync(path.join(newData, ".shortlisted"), { recursive: true });
    fs.writeFileSync(path.join(newData, ".shortlisted", "server.log"), "early log");
    assert.strictEqual(launcherMod.migrateAppDataDir(oldData, newData), newData);
    assert.strictEqual(fs.existsSync(oldData), false);
    assert.strictEqual(fs.existsSync(path.join(newData, ".jobtrack", "db")), true);
    assert.deepStrictEqual(
      fs.readdirSync(launchTmp).filter((n) => n.includes("before-rename")),
      []
    );
    assert.strictEqual(fs.readFileSync(path.join(newData, ".env.local"), "utf-8"), "SUPABASE_URL=x\n");

    // New folder already has data: never overwritten by an old one.
    fs.mkdirSync(oldData, { recursive: true });
    fs.writeFileSync(path.join(oldData, ".env.local"), "OLD=1\n");
    assert.strictEqual(launcherMod.migrateAppDataDir(oldData, newData), newData);
    assert.strictEqual(fs.readFileSync(path.join(newData, ".env.local"), "utf-8"), "SUPABASE_URL=x\n");
    assert.strictEqual(fs.readFileSync(path.join(oldData, ".env.local"), "utf-8"), "OLD=1\n");

    // Meta dir inside the data dir moves too.
    assert.strictEqual(launcherMod.migrateMetaDir(newData), path.join(newData, ".shortlisted"));
    assert.strictEqual(fs.existsSync(path.join(newData, ".shortlisted", "db")), true);
    assert.strictEqual(fs.existsSync(path.join(newData, ".jobtrack")), false);

    // A package updated by a v3.3 updater only has JobTrack.bat: add Shortlisted.bat.
    const pkg = path.join(launchTmp, "pkg");
    fs.mkdirSync(pkg);
    fs.writeFileSync(path.join(pkg, "JobTrack.bat"), launcherMod.windowsLauncherScript());
    assert.strictEqual(launcherMod.ensureLauncherFiles(pkg, "win32"), true);
    assert.strictEqual(
      fs.readFileSync(path.join(pkg, "Shortlisted.bat"), "utf-8"),
      launcherMod.windowsLauncherScript()
    );
    assert.strictEqual(launcherMod.ensureLauncherFiles(pkg, "win32"), false);
    assert.strictEqual(launcherMod.ensureLauncherFiles(pkg, "darwin"), true);
    assert.strictEqual(fs.existsSync(path.join(pkg, "Shortlisted.command")), true);
  } finally {
    fs.rmSync(launchTmp, { recursive: true, force: true });
  }
  console.log("  OK: portable launcher rename migration passed");

  console.log("=== Testing Update Progress Server ===");
  const statusTmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-status-"));
  try {
    const status = updaterMod.createStatus(statusTmp, { id: "run-1", from: "3.0.0", interactive: true });
    status.setStep("download", "done");
    status.setStep("install", "active");
    const onDisk = JSON.parse(
      fs.readFileSync(path.join(statusTmp, ".shortlisted", "update-status.json"), "utf-8")
    );
    assert.strictEqual(onDisk.id, "run-1");
    assert.strictEqual(onDisk.step, "install");

    const server = await updaterMod.startStatusServer(0, status, quietLog);
    assert(server, "status server should start");
    const port = (server.address() as { port: number }).port;
    const get = (p: string, host = `127.0.0.1:${port}`) =>
      new Promise<{ code: number; body: string }>((resolve, reject) => {
        http
          .get({ host: "127.0.0.1", port, path: p, headers: { host } }, (res) => {
            let body = "";
            res.on("data", (c) => (body += c));
            res.on("end", () => resolve({ code: res.statusCode || 0, body }));
          })
          .on("error", reject);
      });

    const json = await get("/api/system/update-status");
    assert.strictEqual(json.code, 200);
    assert.strictEqual(JSON.parse(json.body).steps[1].state, "active");
    assert.strictEqual((await get("/api/system/health")).code, 503);
    const page = await get("/jobs");
    assert.strictEqual(page.code, 200);
    assert(page.body.includes("Updating Shortlisted"));
    assert.strictEqual((await get("/api/system/update-status", "evil.example:80")).code, 403);
    await updaterMod.stopStatusServer(server);
  } finally {
    fs.rmSync(statusTmp, { recursive: true, force: true });
  }
  console.log("  OK: update progress server passed");

  console.log("\nALL TESTS PASSED!");
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
