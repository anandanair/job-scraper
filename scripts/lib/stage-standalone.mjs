import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export function runOrThrow(cmd, args, cwd, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${cmd} ${args.join(" ")}): exit ${res.status}`);
  }
}

export function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function copyExternalPackageTree(rootPackages, webNodeModules, targetNodeModules) {
  const visited = new Set();
  const queue = [...rootPackages];

  while (queue.length > 0) {
    const pkg = queue.shift();
    if (!pkg || visited.has(pkg)) continue;
    visited.add(pkg);

    const srcPkgDir = path.join(webNodeModules, ...pkg.split("/"));
    const pkgJsonPath = path.join(srcPkgDir, "package.json");
    if (!fs.existsSync(pkgJsonPath)) continue;

    const destPkgDir = path.join(targetNodeModules, ...pkg.split("/"));
    copyDir(srcPkgDir, destPkgDir);

    try {
      const meta = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
      const deps = {
        ...(meta.dependencies || {}),
        ...(meta.optionalDependencies || {}),
      };
      for (const depName of Object.keys(deps)) {
        if (!visited.has(depName)) queue.push(depName);
      }
    } catch {
      // ignore malformed package.json
    }
  }
}

/**
 * Stages Next.js standalone output, static/public assets, compiled workers,
 * pdfkit/impit full external trees, SQL schemas, and release notes into `targetAppDir`.
 */
export function stageStandaloneApp({ repoRoot, targetAppDir, skipBuild = false }) {
  const webDir = path.join(repoRoot, "web");
  const targetWebDir = path.join(targetAppDir, "web");

  if (!skipBuild) {
    console.log("[stage-standalone] Building Next.js standalone bundle...");
    runOrThrow("npm", ["--prefix", "web", "run", "build:standalone"], repoRoot, {
      JOBTRACK_BUILD_TARGET: "standalone",
    });
    console.log("[stage-standalone] Bundling background workers...");
    runOrThrow("node", ["scripts/build-workers.mjs"], repoRoot);
  }

  const standaloneRoot = path.join(webDir, ".next", "standalone");
  if (!fs.existsSync(standaloneRoot)) {
    throw new Error(`Missing standalone build at ${standaloneRoot}`);
  }

  fs.rmSync(targetAppDir, { recursive: true, force: true });
  fs.mkdirSync(targetWebDir, { recursive: true });

  copyDir(standaloneRoot, targetAppDir);
  fs.rmSync(path.join(targetAppDir, ".git"), { recursive: true, force: true });
  if (
    !fs.existsSync(path.join(targetWebDir, "server.js")) &&
    fs.existsSync(path.join(targetAppDir, "server.js"))
  ) {
    for (const entry of fs.readdirSync(targetAppDir, { withFileTypes: true })) {
      if (entry.name === "web") continue;
      fs.renameSync(path.join(targetAppDir, entry.name), path.join(targetWebDir, entry.name));
    }
  }

  if (!fs.existsSync(path.join(targetWebDir, "server.js"))) {
    throw new Error(`Standalone server.js not found under ${targetWebDir}`);
  }

  copyDir(path.join(webDir, ".next", "static"), path.join(targetWebDir, ".next", "static"));
  copyDir(path.join(webDir, "public"), path.join(targetWebDir, "public"));
  copyDir(path.join(webDir, "dist-workers"), path.join(targetWebDir, "dist-workers"));

  // Turbopack standalone tracing can omit subfiles/transitive deps of serverExternalPackages
  // (e.g. fontkit/dist/main.cjs, pdfkit/js/data/*.afm, impit native bindings).
  copyExternalPackageTree(
    ["pdfkit", "impit", "pdfjs-dist"],
    path.join(webDir, "node_modules"),
    path.join(targetWebDir, "node_modules")
  );

  // Next.js 16 Turbopack standalone tracing can omit app-route-turbo.runtime.prod.js
  const nextServerSrc = path.join(webDir, "node_modules", "next", "dist", "compiled", "next-server");
  const nextServerDest = path.join(targetWebDir, "node_modules", "next", "dist", "compiled", "next-server");
  if (fs.existsSync(nextServerSrc)) {
    fs.mkdirSync(nextServerDest, { recursive: true });
    for (const file of fs.readdirSync(nextServerSrc)) {
      if (file.endsWith(".runtime.prod.js")) {
        const destFile = path.join(nextServerDest, file);
        if (!fs.existsSync(destFile)) {
          fs.copyFileSync(path.join(nextServerSrc, file), destFile);
        }
      }
    }
  }

  copyDir(path.join(repoRoot, "supabase_setup"), path.join(targetAppDir, "supabase_setup"));
  copyDir(path.join(repoRoot, "release-notes"), path.join(targetAppDir, "release-notes"));
  if (fs.existsSync(path.join(repoRoot, "CHANGELOG.md"))) {
    fs.copyFileSync(path.join(repoRoot, "CHANGELOG.md"), path.join(targetAppDir, "CHANGELOG.md"));
  }
  fs.copyFileSync(path.join(repoRoot, "package.json"), path.join(targetAppDir, "package.json"));
  fs.copyFileSync(path.join(webDir, "package.json"), path.join(targetWebDir, "package.json"));

  for (const envCandidate of [
    path.join(targetAppDir, ".env"),
    path.join(targetAppDir, ".env.local"),
    path.join(targetWebDir, ".env"),
    path.join(targetWebDir, ".env.local"),
  ]) {
    fs.rmSync(envCandidate, { force: true });
  }
}
