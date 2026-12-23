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
import { stopCloudflaredIfRunning } from "./cloudflared";
import { APP_NAME, APP_USER_MODEL_ID, LEGACY_APP_NAME } from "./brand";
import { migrateAppDataDir, migrateMetaDir } from "./migrate";
import { createStartupTimer, type StartupTimer } from "./startupTimer";
import {
  downloadAndInstallDesktopUpdate,
  initDesktopUpdater,
  setBeforeQuitForUpdate,
} from "./updater";
import {
  loadWindowTheme,
  parseWindowTheme,
  sameWindowTheme,
  saveWindowTheme,
  type WindowTheme,
} from "./windowTheme";

type StartupState = { status: "loading" } | { status: "error"; message: string };

/** Shown from the first moment until the server is ready; copied next to main.js at build time. */
const LOADING_PAGE = path.join(__dirname, "loading", "loading.html");
const SERVER_START_TIMEOUT_MS = 45_000;
const WARM_UP_TIMEOUT_MS = 30_000;

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;
let controlServer: http.Server | null = null;
let controlUrl = "";
const controlToken = crypto.randomBytes(24).toString("hex");
let trayHandle: { tray: Electron.Tray; refresh: () => void } | null = null;
let scheduler: DesktopScheduler | null = null;
let isQuitting = false;
let dbHostStopped = false;
let activeBaseUrl = "http://127.0.0.1:3000";
let metaDir = "";
let serverLogFd: number | null = null;
let windowTheme: WindowTheme;
let startupState: StartupState = { status: "loading" };
/** True while a start attempt runs; Retry is ignored meanwhile. */
let booting = false;
/** True once the app has loaded the first time (scheduler, tray and updater are running). */
let booted = false;

/** A startup failure with a message written for the user; others show their own message. */
class StartupError extends Error {}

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

/**
 * Resolves when the server answers its health check. Fails early when the server process
 * exits or can't be started, instead of waiting out the whole timeout.
 */
function waitForServer(child: ChildProcess, port: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      child.off("exit", onExit);
      child.off("error", onError);
      if (err) reject(err);
      else resolve();
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      console.error(`[Shortlisted Desktop] Server exited during startup (code ${code}, signal ${signal}).`);
      finish(new StartupError("The background server stopped unexpectedly. The log may say why."));
    };
    const onError = (err: Error) => {
      console.error("[Shortlisted Desktop] Couldn't start the server:", err);
      finish(new StartupError("The background server couldn't be started. The log may say why."));
    };
    child.once("exit", onExit);
    child.once("error", onError);

    const deadline = Date.now() + timeoutMs;
    (async () => {
      while (!done && Date.now() < deadline) {
        if (await checkHealth(port, 1000)) return finish();
        await new Promise((r) => setTimeout(r, 350));
      }
      finish(
        new StartupError(
          `The background server didn't respond within ${Math.round(timeoutMs / 1000)} seconds.`
        )
      );
    })();
  });
}

/**
 * Requests the first page once before the window switches to it: that first render opens the
 * database and fills caches, and is slow. Doing it here keeps the loading screen up for that
 * part, so the switch shows the app almost at once. Errors are ignored; the window loads anyway.
 */
function warmUp(url: string, timeoutMs = WARM_UP_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      res.on("end", () => resolve());
      res.on("error", () => resolve());
    });
    req.on("timeout", () => {
      req.destroy();
      resolve();
    });
    req.on("error", () => resolve());
  });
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

function isLoadingPageUrl(rawUrl: string | undefined): boolean {
  return Boolean(rawUrl && rawUrl.startsWith("file:") && rawUrl.includes("/loading/loading.html"));
}

/** Opens the main window on the loading screen; boot() switches it to the app when ready. */
function createWindow(showOnCreate: boolean): BrowserWindow {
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
    // Painted before the loading screen (and between it and the app): match them.
    backgroundColor: windowTheme.background,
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
    if (isQuitting) return;
    if (!trayHandle) {
      // Still starting (or startup failed): there's no tray icon to come back from, so
      // closing the window means quitting.
      isQuitting = true;
      app.quit();
      return;
    }
    event.preventDefault();
    win.hide();
  });

  win
    .loadFile(LOADING_PAGE, {
      query: {
        bg: windowTheme.background,
        fg: windowTheme.foreground,
        muted: windowTheme.muted,
        primary: windowTheme.primary,
        dark: windowTheme.dark ? "1" : "0",
      },
    })
    .catch((err) => console.error("[Shortlisted Desktop] Couldn't show the loading screen:", err));
  return win;
}

function setStartupState(state: StartupState) {
  startupState = state;
  const contents = mainWindow?.webContents;
  if (contents && !contents.isDestroyed() && isLoadingPageUrl(contents.getURL())) {
    contents.send("shortlisted:startup-state", state);
  }
}

function describeStartupError(err: unknown): string {
  if (err instanceof StartupError) return err.message;
  const message = err instanceof Error ? err.message : String(err);
  return `Something went wrong while starting: ${message}`;
}

/** Adds a line to server.log, so "Open log" on the error screen shows why startup failed. */
function logToServerLog(line: string) {
  if (!metaDir) return;
  try {
    fs.appendFileSync(
      path.join(metaDir, "server.log"),
      `[${new Date().toISOString()}] [desktop] ${line}\n`
    );
  } catch {
    // the console has it too
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** Starts (or, on Retry, restarts) the local Next.js server and waits until it is healthy. */
async function startServer(): Promise<void> {
  stopServerProcess();

  const runtimeRoot = getRuntimeRoot();
  const webDir = path.join(runtimeRoot, "web");
  const dataDir = app.getPath("userData");
  const serverEntry = app.isPackaged
    ? path.join(webDir, "server.js")
    : path.join(webDir, ".next", "standalone", "web", "server.js");

  if (!fs.existsSync(serverEntry)) {
    logToServerLog(`Standalone Next.js server not found at ${serverEntry}.`);
    throw new StartupError(
      `Some of the app's files are missing. Reinstalling ${APP_NAME} should fix this.`
    );
  }

  if (!controlServer) controlUrl = await startControlServer(controlToken);
  const port = await pickFreePort(3000);
  activeBaseUrl = `http://127.0.0.1:${port}`;

  if (serverLogFd === null) serverLogFd = fs.openSync(path.join(metaDir, "server.log"), "a");
  const child = spawn(process.execPath, [serverEntry], {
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
    stdio: ["ignore", serverLogFd, serverLogFd],
    windowsHide: true,
  });
  serverProcess = child;

  await waitForServer(child, port, SERVER_START_TIMEOUT_MS);
}

/** Scheduler, tray and updater: started once, after the first successful start. */
function startBackgroundServices() {
  const runtimeRoot = getRuntimeRoot();
  const dataDir = app.getPath("userData");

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
    onOpenPhoneAccess: () => {
      showMainWindow();
      if (mainWindow && !mainWindow.isDestroyed() && booted) {
        mainWindow.loadURL(`${activeBaseUrl}/settings?tab=phone`).catch(() => {});
      }
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });

  initDesktopUpdater();
}

/**
 * Brings the app up behind the loading screen: server, first-page warm-up, background
 * services, then switches the window to the app. On failure the loading screen turns into
 * an error screen with Try again / Open log / Quit.
 */
async function boot(timer: StartupTimer) {
  if (booting || booted || isQuitting) return;
  booting = true;
  setStartupState({ status: "loading" });
  try {
    await startServer();
    timer.mark("server ready");

    const envFile = path.join(app.getPath("userData"), ".env.local");
    const initialUrl = fs.existsSync(envFile) ? activeBaseUrl : `${activeBaseUrl}/setup`;
    await warmUp(initialUrl);
    timer.mark("first page");
    if (isQuitting) return;

    startBackgroundServices();
    booted = true;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow
        .loadURL(initialUrl)
        .then(() => {
          timer.mark("shown");
          logToServerLog(`Startup took ${timer.summary()}`);
        })
        .catch(() => {});
    }
  } catch (err) {
    if (isQuitting) return;
    console.error("[Shortlisted Desktop] Boot error:", err);
    logToServerLog(`Startup failed after ${timer.summary()}. ${err instanceof Error ? err.stack || err.message : String(err)}`);
    stopServerProcess();
    setStartupState({ status: "error", message: describeStartupError(err) });
    // Also when started hidden at login: say that it failed instead of quitting silently.
    showMainWindow();
  } finally {
    booting = false;
  }
}

/** Sent only by the loading screen in the main window; anything else is ignored. */
function isFromLoadingPage(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
  return (
    Boolean(mainWindow) &&
    event.sender === mainWindow?.webContents &&
    isLoadingPageUrl(event.senderFrame?.url)
  );
}

function registerIpc() {
  ipcMain.handle("shortlisted:startup-state", (event) =>
    isFromLoadingPage(event) ? startupState : null
  );
  ipcMain.on("shortlisted:startup-retry", (event) => {
    if (isFromLoadingPage(event)) void boot(createStartupTimer(Date.now()));
  });
  ipcMain.on("shortlisted:startup-open-log", (event) => {
    if (!isFromLoadingPage(event) || !metaDir) return;
    shell.openPath(path.join(metaDir, "server.log")).catch(() => {});
  });
  ipcMain.on("shortlisted:startup-quit", (event) => {
    if (!isFromLoadingPage(event)) return;
    isQuitting = true;
    app.quit();
  });
  ipcMain.on("shortlisted:report-theme", (event, value: unknown) => {
    if (!isLocalAppUrl(event.senderFrame?.url ?? "")) return;
    const theme = parseWindowTheme(value);
    if (!theme || sameWindowTheme(theme, windowTheme)) return;
    windowTheme = theme;
    if (metaDir) saveWindowTheme(metaDir, theme);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setBackgroundColor(theme.background);
  });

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
    await Promise.all([
      stopLocalDbHost(app.getPath("userData")),
      stopCloudflaredIfRunning(app.getPath("userData")),
    ]);
  });

  // Windows shows notifications only for an app with an AppUserModelID matching its Start Menu
  // shortcut (electron-builder uses appId from electron-builder.yml).
  if (process.platform === "win32") app.setAppUserModelId(APP_USER_MODEL_ID);

  app.whenReady().then(() => {
    // Counted from when the program was launched, not from when this code first ran.
    const timer = createStartupTimer(process.getCreationTime() ?? Date.now());
    // The window comes first, so a click on the app icon shows something right away; the
    // server starts behind its loading screen.
    try {
      metaDir = migrateMetaDir(app.getPath("userData"));
      fs.mkdirSync(metaDir, { recursive: true });
    } catch (err) {
      console.error("[Shortlisted Desktop] Couldn't prepare the app data folder:", err);
    }
    windowTheme = loadWindowTheme(metaDir);
    registerIpc();
    mainWindow = createWindow(!process.argv.includes("--hidden"));
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
    timer.mark("window");

    repointLoginItem();
    removeLegacyUpdaterCache();
    void boot(timer);
  });
}

app.on("window-all-closed", () => {
  // Stay resident in the system tray until explicit Quit
});

function stopServerProcess() {
  if (serverProcess && serverProcess.exitCode === null && !serverProcess.killed) {
    try {
      serverProcess.kill();
    } catch {}
  }
  serverProcess = null;
}

function stopAppProcesses() {
  scheduler?.stop();
  try {
    controlServer?.close();
  } catch {}
  stopServerProcess();
}

app.on("before-quit", (event) => {
  isQuitting = true;
  stopAppProcesses();
  // The local database host outlives the server process; hold the quit until it has
  // closed the database (at most 5 s), then quit for real.
  if (!dbHostStopped) {
    dbHostStopped = true;
    event.preventDefault();
    Promise.all([
      stopLocalDbHost(app.getPath("userData")),
      stopCloudflaredIfRunning(app.getPath("userData")),
    ]).finally(() => app.quit());
  }
});
