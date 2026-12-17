import {
  compareSemver,
  detectInstallEnvironment,
  fetchRecentReleases,
  getLocalAppVersion,
} from "@/lib/system/releases";
import { FIRST_WHATS_NEW_VERSION, loadBundledNotes, type WhatsNewEntry } from "./bundled";
import { parseReleaseNotes, titleFromReleaseName } from "./notes";

export interface WhatsNewData {
  currentVersion: string;
  installMode: "git" | "archive" | "vercel";
  /** Versions newer than the install, from GitHub Releases (newest first). */
  available: WhatsNewEntry[];
  /** Versions shipped with the install, v3.0.0 and later (newest first). */
  installed: WhatsNewEntry[];
  /** Notes in this checkout for a version not released yet (development only). */
  unreleased: WhatsNewEntry[];
  releaseError: string | null;
}

export async function loadWhatsNew(forceRefresh = false): Promise<WhatsNewData> {
  const { version: currentVersion } = getLocalAppVersion();
  const env = detectInstallEnvironment();
  const { releases, error } = await fetchRecentReleases(forceRefresh);

  const available: WhatsNewEntry[] = releases
    .filter((r) => r.version && compareSemver(r.version, currentVersion) > 0)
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

  // Bundled notes for versions up to the install. In development, notes written
  // ahead of a release are shown too, so they can be previewed while writing.
  const isDev = process.env.NODE_ENV !== "production";
  const bundled = loadBundledNotes(isDev ? "999.999.999" : currentVersion);
  const installed = bundled.filter((e) => compareSemver(e.version, currentVersion) <= 0);
  const unreleased = isDev
    ? bundled.filter(
        (e) =>
          compareSemver(e.version, currentVersion) > 0 &&
          !available.some((a) => a.version === e.version)
      )
    : [];

  return {
    currentVersion,
    installMode: env.installMode,
    available,
    installed,
    unreleased,
    releaseError: error || null,
  };
}

export { FIRST_WHATS_NEW_VERSION };
