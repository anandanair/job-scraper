import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { getPackagedMode, getRuntimeRoot } from "@/lib/paths";
import { stripDownloadGuide } from "@/lib/whats-new/downloads";
import {
  APP_NAME,
  BUILD_VERSION_MARKER,
  LEGACY_APP_NAME,
  LEGACY_BUILD_VERSION_MARKER,
  UPSTREAM_OWNER,
  UPSTREAM_REPO,
} from "@/lib/brand";

export { UPSTREAM_OWNER, UPSTREAM_REPO };

export interface ReleaseAsset {
  name: string;
  downloadUrl: string;
  size: number;
}

export interface ParsedReleaseNotes {
  highlights: string[];
  fixes: string[];
  migrations: string[];
  other: string[];
}

export interface ReleaseInfo {
  version: string;
  tag: string;
  name: string;
  publishedAt: string | null;
  url: string;
  body: string;
  parsed: ParsedReleaseNotes;
  zipballUrl?: string | null;
  tarballUrl?: string | null;
  assets?: ReleaseAsset[];
}

export interface InstallEnvironment {
  repoRoot: string;
  installMode: "vercel" | "git" | "archive" | "portable" | "electron";
  hasGit: boolean;
  gitDirty: boolean;
  originOwner: string | null;
  originRepo: string | null;
  isFork: boolean;
}

export interface ForkSyncStatus {
  owner: string;
  repo: string;
  defaultBranch: string;
  isBehind: boolean;
  behindBy: number;
  status: "up_to_date" | "behind" | "diverged" | "unknown";
  compareUrl: string;
  forkUrl: string;
}

interface CachedRelease {
  fetchedAt: number;
  release: ReleaseInfo | null;
  error?: string;
}

const RELEASE_CACHE_TTL_MS = 10 * 60 * 1000;
let releaseCache: CachedRelease | null = null;

/**
 * Resolves the monorepo or packaged runtime root directory.
 */
export function resolveRepoRoot(): string {
  return getRuntimeRoot();
}

/**
 * The portable release files for a platform, in order of preference: the Shortlisted name,
 * then the JobTrack name used before the rename (v3.4). Releases publish both for a while so
 * v3.3 updaters, which only know the old name, can still update.
 * TODO(rename cleanup, after 2027-06-21): drop the legacy name.
 */
export function getPortableAssetNames(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): string[] {
  let suffix: string | null = null;
  if (platform === "win32" && arch === "x64") suffix = "win-x64";
  else if (platform === "darwin" && (arch === "arm64" || arch === "x64")) suffix = `mac-${arch}`;
  if (!suffix) return [];
  return [`${APP_NAME}-portable-${suffix}.zip`, `${LEGACY_APP_NAME}-portable-${suffix}.zip`];
}

export function findPortableAsset(
  assets: ReleaseAsset[] | undefined,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): ReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  for (const expected of getPortableAssetNames(platform, arch)) {
    const match = assets.find((a) => a.name.toLowerCase() === expected.toLowerCase());
    if (match) return match;
  }
  return null;
}

/**
 * The release files the desktop updater (electron-updater) needs on this computer: its
 * metadata file and the package it points to. Names come from desktop/electron-builder.yml.
 * Empty where there is no desktop build.
 */
export function getDesktopUpdateAssetNames(
  version: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): string[] {
  const v = version.replace(/^v/i, "");
  if (platform === "win32") return ["latest.yml", `${APP_NAME}-Setup-${v}.exe`];
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) {
    return ["latest-mac.yml", `${APP_NAME}-${v}-${arch}.zip`];
  }
  return [];
}

/**
 * True when the release already has the files this install updates from. Releases are kept
 * as drafts until every file is uploaded (release-assets.yml), so this is a safeguard for
 * releases published by hand before their files: without it, Update would fail or a
 * download link would 404. Git and ZIP installs update from the source archive, which every
 * release has.
 */
export function releaseHasUpdateFiles(
  release: Pick<ReleaseInfo, "version" | "assets">,
  installMode: InstallEnvironment["installMode"],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): boolean {
  if (installMode === "portable") return Boolean(findPortableAsset(release.assets, platform, arch));
  if (installMode !== "electron") return true;
  const expected = getDesktopUpdateAssetNames(release.version, platform, arch);
  if (expected.length === 0) return true;
  const names = new Set((release.assets ?? []).map((a) => a.name.toLowerCase()));
  return expected.every((name) => names.has(name.toLowerCase()));
}

/**
 * Reads the installed application version and optional production build marker.
 */
export function getLocalAppVersion(): {
  version: string;
  buildVersion: string | null;
} {
  const root = resolveRepoRoot();
  const packagePaths = [
    path.join(root, "package.json"),
    path.join(root, "web", "package.json"),
  ];

  let version = "0.0.0";
  for (const pkgPath of packagePaths) {
    if (fs.existsSync(/*turbopackIgnore: true*/ pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ pkgPath, "utf-8"));
        if (typeof parsed.version === "string" && parsed.version.trim()) {
          version = parsed.version.trim().replace(/^v/i, "");
          break;
        }
      } catch {
        // ignore malformed package.json
      }
    }
  }

  let buildVersion: string | null = null;
  for (const marker of [BUILD_VERSION_MARKER, LEGACY_BUILD_VERSION_MARKER]) {
    const markerPath = path.join(root, "web", ".next", marker);
    if (!fs.existsSync(/*turbopackIgnore: true*/ markerPath)) continue;
    try {
      buildVersion = fs.readFileSync(/*turbopackIgnore: true*/ markerPath, "utf-8").trim() || null;
    } catch {
      buildVersion = null;
    }
    break;
  }

  return { version, buildVersion };
}

/**
 * Compares two semantic version strings (ignoring leading `v` and prerelease metadata for major.minor.patch).
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (raw: string) => {
    const clean = raw.trim().replace(/^v/i, "").split("-")[0];
    const parts = clean.split(".").map((n) => parseInt(n, 10) || 0);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };

  const [aMaj, aMin, aPat] = parse(a);
  const [bMaj, bMin, bPat] = parse(b);

  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPat !== bPat) return aPat > bPat ? 1 : -1;
  return 0;
}

/**
 * Parses Markdown release notes (matching CHANGELOG.md / GitHub Release style)
 * into structured Highlights, Fixes, Migrations, and Other bullets.
 */
export function parseReleaseMarkdown(body: string): ParsedReleaseNotes {
  const result: ParsedReleaseNotes = {
    highlights: [],
    fixes: [],
    migrations: [],
    other: [],
  };

  if (!body || typeof body !== "string") {
    return result;
  }

  let currentBucket: keyof ParsedReleaseNotes = "other";

  for (const rawLine of stripDownloadGuide(body).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,4}\s+/i.test(line)) {
      const heading = line.replace(/^#{1,4}\s+/, "").toLowerCase();
      if (/highlight|new|feature|added|improv/.test(heading)) {
        currentBucket = "highlights";
      } else if (heading.includes("fix") || heading.includes("bug")) {
        currentBucket = "fixes";
      } else if (heading.includes("migration") || heading.includes("database")) {
        currentBucket = "migrations";
      } else {
        currentBucket = "other";
      }
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch && bulletMatch[1].trim()) {
      result[currentBucket].push(bulletMatch[1].trim());
    }
  }

  return result;
}

/**
 * Detects whether the app is running on Vercel, a local Git clone, or a local ZIP/archive install.
 */
export function detectInstallEnvironment(
  savedOwner?: string | null,
  savedRepo?: string | null
): InstallEnvironment {
  const repoRoot = resolveRepoRoot();
  const isVercel = process.env.VERCEL === "1";
  const packagedMode = isVercel ? null : getPackagedMode();
  const hasGit =
    !isVercel &&
    !packagedMode &&
    fs.existsSync(path.join(repoRoot, ".git"));
  const installMode: InstallEnvironment["installMode"] = isVercel
    ? "vercel"
    : packagedMode === "electron"
    ? "electron"
    : packagedMode === "portable"
    ? "portable"
    : hasGit
    ? "git"
    : "archive";

  let gitDirty = false;
  let originOwner = savedOwner?.trim() || null;
  let originRepo = savedRepo?.trim() || null;

  if (hasGit) {
    try {
      const statusOut = execSync("git status --porcelain", {
        cwd: repoRoot,
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3000,
      })
        .toString("utf-8")
        .trim();
      gitDirty = statusOut.length > 0;
    } catch {
      gitDirty = false;
    }

    if (!originOwner) {
      try {
        const remoteUrl = execSync("git remote get-url origin", {
          cwd: repoRoot,
          stdio: ["ignore", "pipe", "ignore"],
          timeout: 3000,
        })
          .toString("utf-8")
          .trim();
        const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(\.git)?/i);
        if (match) {
          originOwner = match[1];
          originRepo = originRepo || match[2];
        }
      } catch {
        // ignore missing origin
      }
    }
  }

  if (originOwner && !originRepo) {
    originRepo = UPSTREAM_REPO;
  }

  const isFork = Boolean(
    originOwner && originOwner.toLowerCase() !== UPSTREAM_OWNER.toLowerCase()
  );

  return {
    repoRoot,
    installMode,
    hasGit,
    gitDirty,
    originOwner,
    originRepo,
    isFork,
  };
}

/**
 * Fetches the latest GitHub Release from upstream with a short in-memory cache.
 */
export async function fetchLatestRelease(forceRefresh = false): Promise<{
  release: ReleaseInfo | null;
  error?: string;
}> {
  if (
    !forceRefresh &&
    releaseCache &&
    Date.now() - releaseCache.fetchedAt < RELEASE_CACHE_TTL_MS
  ) {
    return { release: releaseCache.release, error: releaseCache.error };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(
      `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/latest`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "Shortlisted-UpdateChecker",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );

    clearTimeout(timer);

    if (res.status === 404) {
      releaseCache = { fetchedAt: Date.now(), release: null };
      return { release: null };
    }

    if (!res.ok) {
      const errText = `GitHub API returned HTTP ${res.status}`;
      releaseCache = { fetchedAt: Date.now(), release: null, error: errText };
      return { release: null, error: errText };
    }

    const data = await res.json();
    const tag = String(data.tag_name || "").trim();
    const version = tag.replace(/^v/i, "");
    const body = String(data.body || "");
    const assets: ReleaseAsset[] = Array.isArray(data.assets)
      ? data.assets
          .filter((a: any) => a?.name && a?.browser_download_url)
          .map((a: any) => ({
            name: String(a.name),
            downloadUrl: String(a.browser_download_url),
            size: Number(a.size || 0),
          }))
      : [];

    const release: ReleaseInfo = {
      version,
      tag,
      name: String(data.name || tag || `v${version}`),
      publishedAt: data.published_at || null,
      url: String(
        data.html_url ||
          `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/tag/${tag}`
      ),
      body,
      parsed: parseReleaseMarkdown(body),
      zipballUrl: data.zipball_url || null,
      tarballUrl: data.tarball_url || null,
      assets,
    };

    releaseCache = { fetchedAt: Date.now(), release };
    return { release };
  } catch (err: any) {
    const error =
      err?.name === "AbortError"
        ? "Timed out checking GitHub for updates."
        : err?.message || "Could not reach GitHub.";
    return { release: releaseCache?.release ?? null, error };
  }
}

interface CachedReleaseList {
  fetchedAt: number;
  releases: ReleaseInfo[];
  error?: string;
}

let releaseListCache: CachedReleaseList | null = null;

/**
 * Fetches the most recent published GitHub Releases (newest first), so the
 * What's New page can show every version a user hasn't installed yet.
 */
export async function fetchRecentReleases(forceRefresh = false): Promise<{
  releases: ReleaseInfo[];
  error?: string;
}> {
  if (
    !forceRefresh &&
    releaseListCache &&
    Date.now() - releaseListCache.fetchedAt < RELEASE_CACHE_TTL_MS
  ) {
    return { releases: releaseListCache.releases, error: releaseListCache.error };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases?per_page=15`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "Shortlisted-UpdateChecker",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    clearTimeout(timer);

    if (!res.ok) {
      const error = `GitHub API returned HTTP ${res.status}`;
      releaseListCache = { fetchedAt: Date.now(), releases: releaseListCache?.releases ?? [], error };
      return { releases: releaseListCache.releases, error };
    }

    const data = (await res.json()) as any[];
    const releases: ReleaseInfo[] = (Array.isArray(data) ? data : [])
      .filter((r) => !r.draft && !r.prerelease && r.tag_name)
      .map((r) => {
        const tag = String(r.tag_name).trim();
        const body = String(r.body || "");
        return {
          version: tag.replace(/^v/i, ""),
          tag,
          name: String(r.name || tag),
          publishedAt: r.published_at || null,
          url: String(
            r.html_url ||
              `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/releases/tag/${tag}`
          ),
          body,
          parsed: parseReleaseMarkdown(body),
          zipballUrl: r.zipball_url || null,
          tarballUrl: r.tarball_url || null,
          assets: Array.isArray(r.assets)
            ? r.assets
                .filter((a: any) => a?.name && a?.browser_download_url)
                .map((a: any) => ({
                  name: String(a.name),
                  downloadUrl: String(a.browser_download_url),
                  size: Number(a.size || 0),
                }))
            : [],
        };
      });

    releaseListCache = { fetchedAt: Date.now(), releases };
    return { releases };
  } catch (err: any) {
    const error =
      err?.name === "AbortError"
        ? "Timed out checking GitHub for updates."
        : err?.message || "Could not reach GitHub.";
    return { releases: releaseListCache?.releases ?? [], error };
  }
}

/**
 * Checks whether a user's public GitHub fork is behind upstream/main.
 */
export async function checkForkSyncStatus(
  owner: string,
  repo: string
): Promise<ForkSyncStatus | null> {
  if (!owner || owner.toLowerCase() === UPSTREAM_OWNER.toLowerCase()) {
    return null;
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Shortlisted-ForkChecker",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!repoRes.ok) {
      clearTimeout(timer);
      return null;
    }

    const repoMeta = await repoRes.json();
    const defaultBranch = String(repoMeta.default_branch || "main");

    const compareRes = await fetch(
      `https://api.github.com/repos/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/compare/${encodeURIComponent(
        `${owner}:${defaultBranch}`
      )}...main`,
      {
        headers,
        signal: controller.signal,
        cache: "no-store",
      }
    );

    clearTimeout(timer);

    if (!compareRes.ok) {
      return {
        owner,
        repo,
        defaultBranch,
        isBehind: false,
        behindBy: 0,
        status: "unknown",
        compareUrl: `https://github.com/${owner}/${repo}`,
        forkUrl: `https://github.com/${owner}/${repo}`,
      };
    }

    const compare = await compareRes.json();
    const aheadBy = Number(compare.ahead_by || 0);
    const forkAheadBy = Number(compare.behind_by || 0);

    let status: ForkSyncStatus["status"] = "up_to_date";
    if (aheadBy > 0 && forkAheadBy > 0) {
      status = "diverged";
    } else if (aheadBy > 0) {
      status = "behind";
    }

    return {
      owner,
      repo,
      defaultBranch,
      isBehind: aheadBy > 0,
      behindBy: aheadBy,
      status,
      compareUrl: String(
        compare.html_url ||
          `https://github.com/${owner}/${repo}/compare/${defaultBranch}...${UPSTREAM_OWNER}:main`
      ),
      forkUrl: `https://github.com/${owner}/${repo}`,
    };
  } catch {
    return null;
  }
}
