import fs from "fs";
import path from "path";
import net from "net";
import http from "http";
import crypto from "crypto";
import { spawn, ChildProcess } from "child_process";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import { DesktopScheduler } from "./scheduler";
import { createDesktopTray } from "./tray";
import { stopLocalDbHost } from "./dbHost";
import { APP_NAME, APP_USER_MODEL_ID, LEGACY_APP_NAME } from "./brand";
import { migrateAppDataDir, migrateMetaDir } from "./migrate";
import {
  downloadAndInstallDesktopUpdate,
  initDesktopUpdater,
  setBeforeQuitForUpdate,
} from "./updater";

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;
let controlServer: http.Server | null = null;
let trayHandle: { tray: Electron.Tray; refresh: () => void } | null = null;
let scheduler: DesktopScheduler | null = null;
let isQuitting = false;
let dbHostStopped = false;
let activeBaseUrl = "http://127.0.0.1:3000";

function getRuntimeRoot(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "app");
  }
  return path.resolve(__dirname, "..", "..");
}

function getAssetsDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "assets");
  }
  return path.resolve(__dirname, "..", "..", "assets");
}

function checkHealth(port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      `http://127.0.0.1:${port}/api/system/health`,
      { timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function pickFreePort(start = 3000, limit = 50): Promise<number> {
  for (let p = start; p < start + limit; p++) {
    if (await isPortAvailable(p)) return p;
  }
  throw new Error(`Could not find an available localhost port for ${APP_NAME}.`);
}

async function waitForHealth(port: number, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 1000)) return;
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`${APP_NAME} server timed out during startup.`);
}

function startControlServer(token: string): Promise<string> {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      if (req.headers["x-shortlisted-token"] !== token) {
        res.writeHead(403);
        res.end();
        return;
      }

      const url = (req.url || "").split("?")[0];
      const json = (code: number, payload: unknown) => {
        res.writeHead(code, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };

      if (req.method === "GET" && url === "/scheduler/status") {
        const login = app.getLoginItemSettings();
        return json(200, {
          enabled: scheduler?.isEnabled() ?? true,
          running: scheduler?.isRunning() ?? false,
          launchAtLogin: login.openAtLogin,
        });
      }

      if (req.method === "POST" && url === "/scheduler/enable") {
        scheduler?.setEnabled(true);
        app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"] });
        trayHandle?.refresh();
        return json(200, { ok: true });
      }

      if (req.method === "POST" && url === "/scheduler/disable") {
        scheduler?.setEnabled(false);
        trayHandle?.refresh();
        return json(200, { ok: true });
      }

      if (req.method === "POST" && url === "/scheduler/run-now") {
        const result = scheduler?.runPipeline(true) ?? { started: false };
        return json(200, result);
      }

      return json(404, { error: "Unknown control endpoint" });
    });

    srv.listen(0, "127.0.0.1", () => {
      controlServer = srv;
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

function isLocalAppUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === new URL(activeBaseUrl).origin;
  } catch {
    return false;
  }
}

function createWindow(startUrl: string, showOnCreate: boolean): BrowserWindow {
  const assetsDir = getAssetsDir();
  const winIcon =
    process.platform === "win32"
      ? path.join(assetsDir, "shortlisted.ico")
      : undefined;

  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: showOnCreate,
    title: APP_NAME,
    icon: winIcon && fs.existsSync(winIcon) ? winIcon : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open external links (job postings, Supabase, GitHub) in user's browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isLocalAppUrl(url)) {
      shell.openExternal(url).catch(() => {});
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!isLocalAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.loadURL(startUrl).catch(() => {});
  return win;
}

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function boot() {
  const startHidden = process.argv.includes("--hidden");
  const runtimeRoot = getRuntimeRoot();
  const webDir = path.join(runtimeRoot, "web");
  const dataDir = app.getPath("userData");
  const metaDir = migrateMetaDir(dataDir);
  fs.mkdirSync(metaDir, { recursive: true });

  const serverEntry = app.isPackaged
    ? path.join(webDir, "server.js")
    : path.join(webDir, ".next", "standalone", "web", "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Standalone Next.js server not found at ${serverEntry}. Build standalone resources first.`
    );
  }

  const controlToken = crypto.randomBytes(24).toString("hex");
  const controlUrl = await startControlServer(controlToken);
  const port = await pickFreePort(3000);
  activeBaseUrl = `http://127.0.0.1:${port}`;

  const logFd = fs.openSync(path.join(metaDir, "server.log"), "a");
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(serverEntry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      SHORTLISTED_PACKAGED: "electron",
      SHORTLISTED_RUNTIME_DIR: runtimeRoot,
      SHORTLISTED_DATA_DIR: dataDir,
      SHORTLISTED_DESKTOP_CONTROL_URL: controlUrl,
      SHORTLISTED_DESKTOP_TOKEN: controlToken,
    },
    stdio: ["ignore", logFd, logFd],
    windowsHide: true,
  });

  await waitForHealth(port, 45_000);

  const envFile = path.join(dataDir, ".env.local");
  const initialUrl = fs.existsSync(envFile)
    ? activeBaseUrl
    : `${activeBaseUrl}/setup`;

  scheduler = new DesktopScheduler({
    runtimeRoot,
    dataDir,
    onStateChange: () => trayHandle?.refresh(),
  });
  scheduler.start();

  trayHandle = createDesktopTray({
    assetsDir: getAssetsDir(),
    scheduler,
    onOpenWindow: () => showMainWindow(),
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });

  initDesktopUpdater();
  mainWindow = createWindow(initialUrl, !startHidden);

  ipcMain.handle("shortlisted:install-update", (event) =>
    downloadAndInstallDesktopUpdate((p) => {
      if (!event.sender.isDestroyed()) event.sender.send("shortlisted:update-progress", p);
    })
  );
  ipcMain.handle("shortlisted:scheduler-status", () => ({
    trayEnabled: scheduler?.isEnabled() ?? true,
    launchAtLogin: app.getLoginItemSettings().openAtLogin,
  }));
  ipcMain.handle("shortlisted:set-launch-at-login", (_e, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: ["--hidden"] });
    trayHandle?.refresh();
    return Boolean(enabled);
  });
  ipcMain.handle("shortlisted:run-pipeline", () =>
    scheduler?.runPipeline(true) ?? { started: false }
  );
  ipcMain.handle("shortlisted:show-window", () => {
    showMainWindow();
  });
}

/**
 * Installs from before the rename to Shortlisted (v3.4) keep their data in the JobTrack app-data
 * folder; productName now names it Shortlisted. Move it before Electron or the server use
 * either folder. If it can't be moved yet, keep using the old one.
 */
if (app.isPackaged) {
  try {
    const newDir = app.getPath("userData");
    const useDir = migrateAppDataDir(path.join(app.getPath("appData"), LEGACY_APP_NAME), newDir);
    if (useDir !== newDir) app.setPath("userData", useDir);
  } catch (err) {
    console.error("[Shortlisted Desktop] Couldn't move the JobTrack data folder:", err);
  }
}

/**
 * Start-at-login is a Run registry value named after the AppUserModelID (unchanged by the
 * rename), but it still points at JobTrack.exe after the upgrade renamed the program.
 * Point it at this executable, keeping its on/off state.
 */
function repointLoginItem(): void {
  if (process.platform !== "win32" || !app.isPackaged) return;
  try {
    const exe = process.execPath.toLowerCase();
    const stale = app
      .getLoginItemSettings({ args: ["--hidden"] })
      .launchItems?.find((item) => item.name === APP_USER_MODEL_ID && item.path.toLowerCase() !== exe);
    if (stale) {
      app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"], enabled: stale.enabled });
    }
  } catch (err) {
    console.error("[Shortlisted Desktop] Couldn't update start at login:", err);
  }
}

/**
 * electron-updater keeps the last downloaded installer in a cache folder named after the npm
 * package, which was jobtrack-desktop before the rename. Remove that copy (around 100 MB) a
 * little after start, once the installer that launched this version has exited.
 * TODO(rename cleanup, after 2027-06-21): drop.
 */
function removeLegacyUpdaterCache(): void {
  if (process.platform !== "win32" || !app.isPackaged) return;
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return;
  const timer = setTimeout(() => {
    fs.rm(path.join(localAppData, "jobtrack-desktop-updater"), { recursive: true, force: true }, () => {
      // still busy or already gone: harmless
    });
  }, 2 * 60_000);
  timer.unref();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  // macOS: clicking the Dock icon brings back the window hidden by Cmd+W / close.
  app.on("activate", () => {
    showMainWindow();
  });

  setBeforeQuitForUpdate(async () => {
    isQuitting = true;
    stopAppProcesses();
    dbHostStopped = true;
    await stopLocalDbHost(app.getPath("userData"));
  });

  // Windows shows notifications only for an app with an AppUserModelID matching its Start Menu
  // shortcut (electron-builder uses appId from electron-builder.yml).
  if (process.platform === "win32") app.setAppUserModelId(APP_USER_MODEL_ID);

  app.whenReady().then(() => {
    repointLoginItem();
    removeLegacyUpdaterCache();
    boot().catch((err) => {
      console.error("[Shortlisted Desktop] Boot error:", err);
      isQuitting = true;
      app.quit();
    });
  });
}

app.on("window-all-closed", () => {
  // Stay resident in the system tray until explicit Quit
});

function stopAppProcesses() {
  scheduler?.stop();
  try {
    controlServer?.close();
  } catch {}
  if (serverProcess && !serverProcess.killed) {
    try {
      serverProcess.kill();
    } catch {}
  }
}

app.on("before-quit", (event) => {
  isQuitting = true;
  stopAppProcesses();
  // The local database host outlives the server process; hold the quit until it has
  // closed the database (at most 5 s), then quit for real.
  if (!dbHostStopped) {
    dbHostStopped = true;
    event.preventDefault();
    stopLocalDbHost(app.getPath("userData")).finally(() => app.quit());
  }
});
