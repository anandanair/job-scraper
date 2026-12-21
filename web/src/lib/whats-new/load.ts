import {
  compareSemver,
  detectInstallEnvironment,
  fetchRecentReleases,
  getLocalAppVersion,
  releaseHasUpdateFiles,
  type InstallEnvironment,
} from "@/lib/system/releases";
import { FIRST_WHATS_NEW_VERSION, loadBundledNotes, type WhatsNewEntry } from "./bundled";
import { parseReleaseNotes, titleFromReleaseName } from "./notes";

export interface WhatsNewData {
  currentVersion: string;
  installMode: InstallEnvironment["installMode"];
  /** Git install with local edits: the update must set them aside first. */
  gitDirty: boolean;
  /** Versions newer than the install whose files are ready, from GitHub Releases (newest first). */
  available: WhatsNewEntry[];
  /** Versions shipped with the install, v3.0.0 and later (newest first). */
  installed: WhatsNewEntry[];
  /** Merged notes fragments for the next release (development only). */
  unreleased: WhatsNewEntry[];
  releaseError: string | null;
}

export async function loadWhatsNew(forceRefresh = false): Promise<WhatsNewData> {
  const { version: currentVersion } = getLocalAppVersion();
  const env = detectInstallEnvironment();
  const { releases, error } = await fetchRecentReleases(forceRefresh);

  const available: WhatsNewEntry[] = releases
    // A release whose files for this install are still uploading isn't offered yet.
    .filter(
      (r) =>
        r.version &&
        compareSemver(r.version, currentVersion) > 0 &&
        releaseHasUpdateFiles(r, env.installMode)
    )
    .map((r) => {
      const notes = parseReleaseNotes(r.body);
      return {
        ...notes,
        version: r.version,
        title: titleFromReleaseName(r.name) || notes.title,
        date: r.publishedAt ? r.publishedAt.slice(0, 10) : null,
        source: "curated" as const,
        url: r.url,
      };
    })
    .sort((a, b) => compareSemver(b.version, a.version));

  // Notes shipped with the install. In development, unreleased notes fragments
  // (release-notes/next/) are shown as a draft so they can be previewed.
  const isDev = process.env.NODE_ENV !== "production";
  const { entries: installed, draft } = loadBundledNotes(currentVersion, { drafts: isDev });
  const unreleased = draft ? [draft] : [];

  return {
    currentVersion,
    installMode: env.installMode,
    gitDirty: env.installMode === "git" && env.gitDirty,
    available,
    installed,
    unreleased,
    releaseError: error || null,
  };
}

export { FIRST_WHATS_NEW_VERSION };
