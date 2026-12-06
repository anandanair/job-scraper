import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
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

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jobtrack-updater-test-"));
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
  const vbs = buildWindowsVbsScript("C:\\Users\\Test\\JobTrack\\web", "C:\\Users\\Test\\JobTrack\\.jobtrack\\scheduler.log");
  assert(vbs.includes("WScript.Shell"));
  assert(vbs.includes("npm run pipeline"));
  assert(vbs.includes(", 0, False"));

  const plist = buildMacOsLaunchdPlist("/Users/test/JobTrack/web", "/Users/test/JobTrack/.jobtrack/scheduler.log", "/opt/homebrew/bin");
  assert(plist.includes("com.jobtrack.pipeline"));
  assert(plist.includes("&amp;&amp;"));
  assert(plist.includes("<integer>3600</integer>"));

  const cron = buildLinuxCronLine("/home/test/JobTrack/web", "/home/test/JobTrack/.jobtrack/scheduler.log", "/usr/local/bin");
  assert(cron.includes("15 * * * *"));
  assert(cron.includes("# JobTrack-Hourly-Pipeline"));
  console.log("  OK: OS scheduler template builders passed");

  console.log("\nALL TESTS PASSED!");
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
