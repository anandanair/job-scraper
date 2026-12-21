import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { NextRequest, NextResponse } from "next/server";
import {
  checkForkSyncStatus,
  compareSemver,
  detectInstallEnvironment,
  fetchLatestRelease,
  findPortableAsset,
  getLocalAppVersion,
  releaseHasUpdateFiles,
  UPSTREAM_OWNER,
  UPSTREAM_REPO,
} from "@/lib/system/releases";
import { getDataDir } from "@/lib/paths";
import { newestMetaFile } from "@/lib/meta-dir";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { titleFromReleaseName } from "@/lib/whats-new/notes";
import { demoGuard } from "@/lib/demo/guard";

/** When the updater last ran here and whether it finished (from its log). */
function readLastUpdate(repoRoot: string): { at: string; ok: boolean } | null {
  const logPath = newestMetaFile(repoRoot, "last-update.log");
  if (!logPath) return null;
  try {
    const stat = fs.statSync(logPath);
    const text = fs.readFileSync(logPath, "utf-8");
    const ok = text.includes("Update & build check complete.") && !text.includes("[ERROR]");
    return { at: stat.mtime.toISOString(), ok };
  } catch {
    return null;
  }
}

export const dynamic = "force-dynamic";

const SAFE_TAG_REGEX = /^v?\d+\.\d+\.\d+(-[a-zA-Z0-9._-]+)?$/;

async function readSavedRepoSettings(): Promise<{
  owner: string | null;
  repo: string | null;
  automationMode: string | null;
}> {
  if (!isSupabaseConfigured()) {
    return { owner: null, repo: null, automationMode: null };
  }

  try {
    const supabase = createSupabaseStaticClient();
    const { data } = await supabase
      .from("app_settings")
      .select("github_repo_owner, github_repo_name, automation_mode")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return {
      owner: data?.github_repo_owner || null,
      repo: data?.github_repo_name || null,
      automationMode: data?.automation_mode || null,
    };
  } catch {
    return { owner: null, repo: null, automationMode: null };
  }
}

export async function GET(request: NextRequest) {
  try {
    const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
    const { version: currentVersion, buildVersion } = getLocalAppVersion();
    const saved = await readSavedRepoSettings();
    const env = detectInstallEnvironment(saved.owner, saved.repo);

    const [{ release: latestRelease, error: releaseError }, forkStatus] =
      await Promise.all([
        fetchLatestRelease(forceRefresh),
        env.isFork && env.originOwner && env.originRepo
          ? checkForkSyncStatus(env.originOwner, env.originRepo)
          : Promise.resolve(null),
      ]);

    const newerRelease = Boolean(
      latestRelease?.version &&
        compareSemver(latestRelease.version, currentVersion) > 0
    );
    // Offer the update only once this install's files are on the release, so Update and
    // the download links never point at files that are still being built.
    const updateFilesReady = Boolean(
      latestRelease && releaseHasUpdateFiles(latestRelease, env.installMode)
    );
    const updateAvailable = newerRelease && updateFilesReady;

    return NextResponse.json({
      currentVersion,
      buildVersion,
      installMode: env.installMode,
      hasGit: env.hasGit,
      gitDirty: env.gitDirty,
      automationMode: saved.automationMode,
      upstreamUrl: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
      latestRelease: latestRelease
        ? { ...latestRelease, title: titleFromReleaseName(latestRelease.name) }
        : null,
      releaseError: releaseError || null,
      updateAvailable,
      /** A newer release exists but this install's files aren't uploaded yet. */
      updatePending: newerRelease && !updateFilesReady,
      lastUpdate: env.installMode === "vercel" ? null : readLastUpdate(getDataDir()),
      forkStatus,
      portableAssetAvailable:
        env.installMode === "portable"
          ? Boolean(findPortableAsset(latestRelease?.assets))
          : undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to check for updates" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const env = detectInstallEnvironment();

    if (env.installMode === "vercel") {
      return NextResponse.json(
        {
          error:
            "In-app disk updates are disabled on Vercel deployments. Sync your GitHub fork and redeploy on Vercel.",
        },
        { status: 400 }
      );
    }

    if (env.installMode === "electron") {
      return NextResponse.json(
        {
          error:
            "Desktop app updates are handled by the Shortlisted desktop updater.",
        },
        { status: 400 }
      );
    }

    let body: { targetTag?: string; stashLocalChanges?: boolean } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const rawTag = (body.targetTag || "main").trim();
    const isMain = rawTag === "main";
    if (!isMain && !SAFE_TAG_REGEX.test(rawTag)) {
      return NextResponse.json(
        { error: "Invalid release tag format." },
        { status: 400 }
      );
    }

    const updaterCandidates = [
      path.join(env.repoRoot, "scripts", "updater.mjs"),
      path.join(env.repoRoot, "..", "scripts", "updater.mjs"),
    ];
    const sourceUpdater = updaterCandidates.find((p) => fs.existsSync(p));
    if (!sourceUpdater) {
      return NextResponse.json(
        {
          error:
            "Updater script (scripts/updater.mjs) not found. Please run update.bat or update.sh once.",
        },
        { status: 404 }
      );
    }

    // Copy updater to OS temp dir so it can replace files (and itself) cleanly on Windows.
    const tempUpdater = path.join(
      os.tmpdir(),
      `shortlisted-updater-${Date.now()}.mjs`
    );
    fs.copyFileSync(sourceUpdater, tempUpdater);

    const isPortable = env.installMode === "portable";
    const portableRoot =
      isPortable && path.basename(env.repoRoot).toLowerCase() === "app"
        ? path.resolve(env.repoRoot, "..")
        : env.repoRoot;
    const dataDir = getDataDir();

    const args = [
      tempUpdater,
      "--repo-root",
      portableRoot,
      "--data-dir",
      dataDir,
      "--wait-pid",
      String(process.pid),
      "--port",
      String(process.env.PORT || "3000"),
      "--restart",
    ];

    if (isPortable) {
      args.push("--portable");
    }

    if (isMain) {
      args.push("--channel", "main");
    } else {
      args.push("--tag", rawTag.startsWith("v") ? rawTag : `v${rawTag}`);
    }

    if (body.stashLocalChanges) {
      args.push("--stash");
    }

    // Lets the page follow this run in .shortlisted/update-status.json.
    const updateId = crypto.randomUUID();
    args.push("--update-id", updateId);

    // Portable on Windows runs node.exe from <portable>/runtime, which the updater
    // replaces. Windows will not rename a folder whose program is still running,
    // so the updater runs from a temporary copy of node.exe instead.
    let updaterNode = process.execPath;
    if (isPortable && process.platform === "win32") {
      try {
        const tempNode = path.join(os.tmpdir(), `shortlisted-node-${Date.now()}.exe`);
        fs.copyFileSync(process.execPath, tempNode);
        updaterNode = tempNode;
      } catch (copyErr) {
        console.warn("Could not copy node.exe for the updater:", copyErr);
      }
    }

    const child = spawn(/*turbopackIgnore: true*/ updaterNode, args, {
      cwd: os.tmpdir(),
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();

    // Give Next.js time to flush the HTTP response before exiting so Windows
    // releases file locks on .next and native node_modules binaries.
    setTimeout(() => {
      process.exit(0);
    }, 400);

    return NextResponse.json({
      started: true,
      updateId,
      targetTag: rawTag,
      message: "Updating Shortlisted and restarting server...",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to launch updater." },
      { status: 500 }
    );
  }
}
