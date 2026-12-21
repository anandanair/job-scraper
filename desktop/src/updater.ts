import { app, dialog, shell } from "electron";
import { autoUpdater } from "electron-updater";
import { APP_NAME, UPSTREAM_RELEASES_URL } from "./brand";

export interface UpdateResult {
  ok: boolean;
  error?: string;
}

let beforeQuitForUpdate: () => void | Promise<void> = () => {};

/**
 * Registers what must happen before the app quits to install an update. On macOS,
 * quitAndInstall closes windows before before-quit fires, so the main window's
 * hide-on-close handler would otherwise cancel the quit and the update never installs.
 */
export function setBeforeQuitForUpdate(handler: () => void | Promise<void>): void {
  beforeQuitForUpdate = handler;
}

export function initDesktopUpdater(): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
}

export async function checkForUpdatesInteractive(): Promise<void> {
  if (!app.isPackaged) {
    await dialog.showMessageBox({
      type: "info",
      title: "Updates in Dev Mode",
      message: `Auto-updates are only active in packaged ${APP_NAME} releases.`,
    });
    return;
  }

  try {
    const result = await autoUpdater.checkForUpdates();
    const nextVersion = result?.updateInfo?.version;
    if (!nextVersion || nextVersion === app.getVersion()) {
      await dialog.showMessageBox({
        type: "info",
        title: "Up to Date",
        message: `You're on the latest version of ${APP_NAME} (v${app.getVersion()}).`,
      });
      return;
    }

    const choice = await dialog.showMessageBox({
      type: "question",
      buttons: ["Update & Restart", "Later"],
      defaultId: 0,
      title: `${APP_NAME} v${nextVersion} Available`,
      message: `Download and install ${APP_NAME} v${nextVersion}?`,
    });
    if (choice.response === 0) {
      const outcome = await downloadAndInstallDesktopUpdate();
      if (!outcome.ok && outcome.error) {
        await dialog.showErrorBox("Update Failed", outcome.error);
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    await dialog.showErrorBox("Update Check Failed", msg);
  }
}

export async function downloadAndInstallDesktopUpdate(
  onProgress?: (p: { percent: number }) => void
): Promise<UpdateResult> {
  if (!app.isPackaged) {
    return {
      ok: false,
      error: "Desktop auto-updates are disabled in development mode.",
    };
  }

  try {
    const report = (p: { percent: number }) => onProgress?.({ percent: p.percent });
    autoUpdater.on("download-progress", report);
    try {
      await autoUpdater.checkForUpdates();
      await autoUpdater.downloadUpdate();
    } finally {
      autoUpdater.off("download-progress", report);
    }
    onProgress?.({ percent: 100 });
    // Give renderer a moment to finish responding before quitting
    // The handler also stops the local database host, which runs on this app's binary
    // and would otherwise keep it locked while the installer replaces it.
    setTimeout(() => {
      Promise.resolve(beforeQuitForUpdate())
        .catch(() => {})
        .finally(() => autoUpdater.quitAndInstall(false, true));
    }, 300);
    return { ok: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    // Unsigned macOS builds cannot self-replace via Squirrel.Mac; open release page gracefully.
    if (
      process.platform === "darwin" &&
      /code signature|squirrel|validat/i.test(message)
    ) {
      shell.openExternal(UPSTREAM_RELEASES_URL);
      return {
        ok: false,
        error:
          "Opened the latest release page because unsigned macOS builds require dragging the updated app manually.",
      };
    }
    return { ok: false, error: message };
  }
}
