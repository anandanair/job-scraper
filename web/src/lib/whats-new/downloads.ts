/**
 * The "which file do I download?" guide added to the end of every GitHub Release body,
 * right above GitHub's list of files.
 *
 * The in-app parsers (parseReleaseNotes, parseReleaseMarkdown, and the ones in older
 * installed versions) only read headings and bullets, and drop sections without bullets.
 * So the guide uses a heading, tables and plain lines, never a bullet, and the current
 * parsers also cut it out by its markers.
 *
 * File names must match .github/workflows/release-assets.yml and desktop/electron-builder.yml.
 * Keep this module free of Node and React imports: it also runs in CI.
 */
import { UPSTREAM_URL } from "../brand";

export const DOWNLOAD_GUIDE_START = "<!-- downloads:start -->";
export const DOWNLOAD_GUIDE_END = "<!-- downloads:end -->";

/** The installer each kind of computer should download. */
export function installerFileNames(version: string) {
  const v = version.replace(/^v/i, "");
  return {
    windows: `Shortlisted-Setup-${v}.exe`,
    macAppleChip: `Shortlisted-${v}-Mac-Apple-Chip.dmg`,
    macIntel: `Shortlisted-${v}-Mac-Intel.dmg`,
  };
}

export function renderDownloadGuide(version: string, repoUrl: string = UPSTREAM_URL): string {
  const v = version.replace(/^v/i, "");
  const files = installerFileNames(v);
  const link = (name: string) => `[**${name}**](${repoUrl}/releases/download/v${v}/${name})`;

  return [
    DOWNLOAD_GUIDE_START,
    "## 📥 Which file do I download?",
    "",
    "You only need **one** file. Find your computer below and click its file to download it.",
    "",
    "| Your computer | Download this |",
    "| --- | --- |",
    `| 🪟 **Windows** 10 or 11 | ${link(files.windows)} |`,
    `| 🍎 **Mac with an Apple chip** (M1, M2, M3, M4 and newer) | ${link(files.macAppleChip)} |`,
    `| 🍎 **Mac with an Intel chip** (most Macs from before 2021) | ${link(files.macIntel)} |`,
    "",
    "**Not sure which Mac you have?** Click the Apple menu (top-left corner of the screen) → **About This Mac**. If it says **Chip: Apple M…**, pick Apple chip. If it says **Processor: … Intel**, pick Intel.",
    "",
    "**Opening it the first time:** Shortlisted isn't signed by Microsoft or Apple yet, so your computer may warn you.",
    "On **Windows**, click **More info** → **Run anyway**.",
    "On a **Mac**, open the downloaded file, drag **Shortlisted** into **Applications**, then right-click it there and choose **Open**.",
    "",
    "Already have Shortlisted? You don't need to download anything: the app updates itself.",
    "",
    "<details>",
    "<summary><b>What are all the other files?</b> (you can ignore them)</summary>",
    "",
    "| File | What it is |",
    "| --- | --- |",
    "| `Shortlisted-portable-….zip` | Portable version: runs from a folder without installing and opens in your browser. Unzip it and double-click `Shortlisted.bat` (Windows) or `Shortlisted.command` (Mac). |",
    `| \`Shortlisted-${v}-arm64.zip\`, \`Shortlisted-${v}-x64.zip\` | Used by the Mac app to update itself. |`,
    "| `….blockmap`, `latest.yml`, `latest-mac.yml` | Used by the app to update itself. |",
    "| `JobTrack-portable-….zip` | Copies of the portable version under the app's old name, for older versions updating themselves. |",
    "| Source code | For developers. |",
    "",
    "</details>",
    DOWNLOAD_GUIDE_END,
  ].join("\n");
}

/** Removes the download guide from a release body, so only the notes remain. */
export function stripDownloadGuide(body: string): string {
  if (!body) return body;
  const start = body.indexOf(DOWNLOAD_GUIDE_START);
  if (start === -1) return body;
  const end = body.indexOf(DOWNLOAD_GUIDE_END, start);
  const tail = end === -1 ? "" : body.slice(end + DOWNLOAD_GUIDE_END.length);
  return `${body.slice(0, start)}${tail}`.trim();
}
