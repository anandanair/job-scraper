import fs from "fs";
import path from "path";
import { app, Menu, nativeImage, Tray } from "electron";
import { DesktopScheduler } from "./scheduler";
import { checkForUpdatesInteractive } from "./updater";
import { APP_NAME, APP_TAGLINE } from "./brand";

export function createDesktopTray(opts: {
  assetsDir: string;
  onOpenWindow: () => void;
  onOpenPhoneAccess?: () => void;
  onQuit: () => void;
  scheduler: DesktopScheduler;
}): { tray: Tray; refresh: () => void } {
  const iconCandidate =
    process.platform === "win32"
      ? path.join(opts.assetsDir, "shortlisted.ico")
      : path.join(opts.assetsDir, "tray-icon.png");

  let icon = fs.existsSync(iconCandidate)
    ? nativeImage.createFromPath(iconCandidate)
    : nativeImage.createEmpty();

  if (process.platform === "darwin" && !icon.isEmpty()) {
    icon = icon.resize({ width: 18, height: 18 });
  }

  const tray = new Tray(icon);
  tray.setToolTip(`${APP_NAME}: ${APP_TAGLINE.toLowerCase()}`);

  const refresh = () => {
    const loginSettings = app.getLoginItemSettings();
    const isRunning = opts.scheduler.isRunning();
    const scheduleEnabled = opts.scheduler.isEnabled();

    const menu = Menu.buildFromTemplate([
      {
        label: `Open ${APP_NAME}`,
        click: () => opts.onOpenWindow(),
      },
      ...(opts.onOpenPhoneAccess
        ? [
            {
              label: "Phone Access...",
              click: () => opts.onOpenPhoneAccess?.(),
            },
          ]
        : []),
      { type: "separator" },
      {
        label: isRunning ? "Pipeline Running..." : "Run Pipeline Now",
        enabled: !isRunning,
        click: () => opts.scheduler.runPipeline(true),
      },
      {
        label: "Hourly Background Schedule",
        type: "checkbox",
        checked: scheduleEnabled,
        click: (item) => opts.scheduler.setEnabled(item.checked),
      },
      {
        label: "Launch at Login",
        type: "checkbox",
        checked: loginSettings.openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({
            openAtLogin: item.checked,
            args: ["--hidden"],
          });
          refresh();
        },
      },
      { type: "separator" },
      {
        label: "Check for Updates...",
        click: () => {
          checkForUpdatesInteractive().catch(() => {});
        },
      },
      { type: "separator" },
      {
        label: `Quit ${APP_NAME}`,
        click: () => opts.onQuit(),
      },
    ]);

    tray.setContextMenu(menu);
  };

  tray.on("double-click", () => opts.onOpenWindow());
  refresh();
  return { tray, refresh };
}
