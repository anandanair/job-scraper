"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/main.ts
var import_fs3 = __toESM(require("fs"));
var import_path3 = __toESM(require("path"));
var import_net = __toESM(require("net"));
var import_http = __toESM(require("http"));
var import_crypto = __toESM(require("crypto"));
var import_child_process2 = require("child_process");
var import_electron3 = require("electron");

// src/scheduler.ts
var import_fs = __toESM(require("fs"));
var import_path = __toESM(require("path"));
var import_child_process = require("child_process");
var DesktopScheduler = class {
  constructor(opts) {
    this.opts = opts;
  }
  opts;
  timer = null;
  startupTimer = null;
  running = false;
  get metaDir() {
    return import_path.default.join(this.opts.dataDir, ".jobtrack");
  }
  get configPath() {
    return import_path.default.join(this.metaDir, "tray-schedule.json");
  }
  get logPath() {
    return import_path.default.join(this.metaDir, "scheduler.log");
  }
  get webDir() {
    return import_path.default.join(this.opts.runtimeRoot, "web");
  }
  get compiledPipelinePath() {
    return import_path.default.join(this.webDir, "dist-workers", "run-scheduled-pipeline.cjs");
  }
  isEnabled() {
    try {
      if (!import_fs.default.existsSync(this.configPath)) return true;
      const parsed = JSON.parse(
        import_fs.default.readFileSync(this.configPath, "utf-8")
      );
      return parsed.enabled !== false;
    } catch {
      return true;
    }
  }
  setEnabled(enabled) {
    import_fs.default.mkdirSync(this.metaDir, { recursive: true });
    import_fs.default.writeFileSync(
      this.configPath,
      JSON.stringify({ enabled, updatedAt: (/* @__PURE__ */ new Date()).toISOString() }, null, 2),
      "utf-8"
    );
    this.opts.onStateChange?.();
  }
  isRunning() {
    return this.running;
  }
  start() {
    this.stop();
    this.startupTimer = setTimeout(() => {
      if (this.isEnabled()) {
        this.runPipeline(false);
      }
    }, 9e4);
    this.timer = setInterval(() => {
      if (this.isEnabled()) {
        this.runPipeline(false);
      }
    }, 60 * 60 * 1e3);
  }
  stop() {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
  runPipeline(force = false) {
    if (this.running) {
      return { started: false, error: "Pipeline is already running." };
    }
    const compiled = this.compiledPipelinePath;
    if (!import_fs.default.existsSync(compiled)) {
      return { started: false, error: `Pipeline worker missing: ${compiled}` };
    }
    import_fs.default.mkdirSync(this.metaDir, { recursive: true });
    const outFd = import_fs.default.openSync(this.logPath, "a");
    const args = [compiled, ...force ? ["--force"] : []];
    this.running = true;
    this.opts.onStateChange?.();
    const child = (0, import_child_process.spawn)(process.execPath, args, {
      cwd: this.webDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        JOBTRACK_PACKAGED: "electron",
        JOBTRACK_RUNTIME_DIR: this.opts.runtimeRoot,
        JOBTRACK_DATA_DIR: this.opts.dataDir
      },
      stdio: ["ignore", outFd, outFd],
      windowsHide: true
    });
    child.on("exit", () => {
      this.running = false;
      try {
        import_fs.default.closeSync(outFd);
      } catch {
      }
      this.opts.onStateChange?.();
    });
    child.on("error", () => {
      this.running = false;
      try {
        import_fs.default.closeSync(outFd);
      } catch {
      }
      this.opts.onStateChange?.();
    });
    return { started: true };
  }
};

// src/tray.ts
var import_fs2 = __toESM(require("fs"));
var import_path2 = __toESM(require("path"));
var import_electron2 = require("electron");

// src/updater.ts
var import_electron = require("electron");
var import_electron_updater = require("electron-updater");
function initDesktopUpdater() {
  if (!import_electron.app.isPackaged) return;
  import_electron_updater.autoUpdater.autoDownload = false;
  import_electron_updater.autoUpdater.autoInstallOnAppQuit = true;
}
async function checkForUpdatesInteractive() {
  if (!import_electron.app.isPackaged) {
    await import_electron.dialog.showMessageBox({
      type: "info",
      title: "Updates in Dev Mode",
      message: "Auto-updates are only active in packaged JobTrack releases."
    });
    return;
  }
  try {
    const result = await import_electron_updater.autoUpdater.checkForUpdates();
    const nextVersion = result?.updateInfo?.version;
    if (!nextVersion || nextVersion === import_electron.app.getVersion()) {
      await import_electron.dialog.showMessageBox({
        type: "info",
        title: "Up to Date",
        message: `You're on the latest version of JobTrack (v${import_electron.app.getVersion()}).`
      });
      return;
    }
    const choice = await import_electron.dialog.showMessageBox({
      type: "question",
      buttons: ["Update & Restart", "Later"],
      defaultId: 0,
      title: `JobTrack v${nextVersion} Available`,
      message: `Download and install JobTrack v${nextVersion}?`
    });
    if (choice.response === 0) {
      const outcome = await downloadAndInstallDesktopUpdate();
      if (!outcome.ok && outcome.error) {
        await import_electron.dialog.showErrorBox("Update Failed", outcome.error);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await import_electron.dialog.showErrorBox("Update Check Failed", msg);
  }
}
async function downloadAndInstallDesktopUpdate(onProgress) {
  if (!import_electron.app.isPackaged) {
    return {
      ok: false,
      error: "Desktop auto-updates are disabled in development mode."
    };
  }
  try {
    const report = (p) => onProgress?.({ percent: p.percent });
    import_electron_updater.autoUpdater.on("download-progress", report);
    try {
      await import_electron_updater.autoUpdater.checkForUpdates();
      await import_electron_updater.autoUpdater.downloadUpdate();
    } finally {
      import_electron_updater.autoUpdater.off("download-progress", report);
    }
    onProgress?.({ percent: 100 });
    setTimeout(() => {
      import_electron_updater.autoUpdater.quitAndInstall(false, true);
    }, 300);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (process.platform === "darwin" && /code signature|squirrel|validat/i.test(message)) {
      import_electron.shell.openExternal(
        "https://github.com/anandanair/job-scraper/releases/latest"
      );
      return {
        ok: false,
        error: "Opened the latest release page because unsigned macOS builds require dragging the updated app manually."
      };
    }
    return { ok: false, error: message };
  }
}

// src/tray.ts
function createDesktopTray(opts) {
  const iconCandidate = process.platform === "win32" ? import_path2.default.join(opts.assetsDir, "jobtrack.ico") : import_path2.default.join(opts.assetsDir, "tray-icon.png");
  let icon = import_fs2.default.existsSync(iconCandidate) ? import_electron2.nativeImage.createFromPath(iconCandidate) : import_electron2.nativeImage.createEmpty();
  if (process.platform === "darwin" && !icon.isEmpty()) {
    icon = icon.resize({ width: 18, height: 18 });
  }
  const tray = new import_electron2.Tray(icon);
  tray.setToolTip("JobTrack \u2014 Autonomous Job Discovery");
  const refresh = () => {
    const loginSettings = import_electron2.app.getLoginItemSettings();
    const isRunning = opts.scheduler.isRunning();
    const scheduleEnabled = opts.scheduler.isEnabled();
    const menu = import_electron2.Menu.buildFromTemplate([
      {
        label: "Open JobTrack",
        click: () => opts.onOpenWindow()
      },
      { type: "separator" },
      {
        label: isRunning ? "Pipeline Running..." : "Run Pipeline Now",
        enabled: !isRunning,
        click: () => opts.scheduler.runPipeline(true)
      },
      {
        label: "Hourly Background Schedule",
        type: "checkbox",
        checked: scheduleEnabled,
        click: (item) => opts.scheduler.setEnabled(item.checked)
      },
      {
        label: "Launch at Login",
        type: "checkbox",
        checked: loginSettings.openAtLogin,
        click: (item) => {
          import_electron2.app.setLoginItemSettings({
            openAtLogin: item.checked,
            args: ["--hidden"]
          });
          refresh();
        }
      },
      { type: "separator" },
      {
        label: "Check for Updates...",
        click: () => {
          checkForUpdatesInteractive().catch(() => {
          });
        }
      },
      { type: "separator" },
      {
        label: "Quit JobTrack",
        click: () => opts.onQuit()
      }
    ]);
    tray.setContextMenu(menu);
  };
  tray.on("double-click", () => opts.onOpenWindow());
  refresh();
  return { tray, refresh };
}

// src/main.ts
var mainWindow = null;
var serverProcess = null;
var controlServer = null;
var trayHandle = null;
var scheduler = null;
var isQuitting = false;
var activeBaseUrl = "http://127.0.0.1:3000";
function getRuntimeRoot() {
  if (import_electron3.app.isPackaged) {
    return import_path3.default.join(process.resourcesPath, "app");
  }
  return import_path3.default.resolve(__dirname, "..", "..");
}
function getAssetsDir() {
  if (import_electron3.app.isPackaged) {
    return import_path3.default.join(process.resourcesPath, "assets");
  }
  return import_path3.default.resolve(__dirname, "..", "..", "assets");
}
function checkHealth(port, timeoutMs = 1e3) {
  return new Promise((resolve) => {
    const req = import_http.default.get(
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
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const srv = import_net.default.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}
async function pickFreePort(start = 3e3, limit = 50) {
  for (let p = start; p < start + limit; p++) {
    if (await isPortAvailable(p)) return p;
  }
  throw new Error("Could not find an available localhost port for JobTrack.");
}
async function waitForHealth(port, timeoutMs = 45e3) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkHealth(port, 1e3)) return;
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error("JobTrack server timed out during startup.");
}
function startControlServer(token) {
  return new Promise((resolve) => {
    const srv = import_http.default.createServer((req, res) => {
      if (req.headers["x-jobtrack-token"] !== token) {
        res.writeHead(403);
        res.end();
        return;
      }
      const url = (req.url || "").split("?")[0];
      const json = (code, payload) => {
        res.writeHead(code, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.method === "GET" && url === "/scheduler/status") {
        const login = import_electron3.app.getLoginItemSettings();
        return json(200, {
          enabled: scheduler?.isEnabled() ?? true,
          running: scheduler?.isRunning() ?? false,
          launchAtLogin: login.openAtLogin
        });
      }
      if (req.method === "POST" && url === "/scheduler/enable") {
        scheduler?.setEnabled(true);
        import_electron3.app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"] });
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
function isLocalAppUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === new URL(activeBaseUrl).origin;
  } catch {
    return false;
  }
}
function createWindow(startUrl, showOnCreate) {
  const assetsDir = getAssetsDir();
  const winIcon = process.platform === "win32" ? import_path3.default.join(assetsDir, "jobtrack.ico") : void 0;
  const win = new import_electron3.BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: showOnCreate,
    title: "JobTrack",
    icon: winIcon && import_fs3.default.existsSync(winIcon) ? winIcon : void 0,
    autoHideMenuBar: true,
    webPreferences: {
      preload: import_path3.default.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isLocalAppUrl(url)) {
      import_electron3.shell.openExternal(url).catch(() => {
      });
      return { action: "deny" };
    }
    return { action: "allow" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isLocalAppUrl(url)) {
      event.preventDefault();
      import_electron3.shell.openExternal(url).catch(() => {
      });
    }
  });
  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.loadURL(startUrl).catch(() => {
  });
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
  const webDir = import_path3.default.join(runtimeRoot, "web");
  const dataDir = import_electron3.app.getPath("userData");
  const metaDir = import_path3.default.join(dataDir, ".jobtrack");
  import_fs3.default.mkdirSync(metaDir, { recursive: true });
  const serverEntry = import_electron3.app.isPackaged ? import_path3.default.join(webDir, "server.js") : import_path3.default.join(webDir, ".next", "standalone", "web", "server.js");
  if (!import_fs3.default.existsSync(serverEntry)) {
    throw new Error(
      `Standalone Next.js server not found at ${serverEntry}. Build standalone resources first.`
    );
  }
  const controlToken = import_crypto.default.randomBytes(24).toString("hex");
  const controlUrl = await startControlServer(controlToken);
  const port = await pickFreePort(3e3);
  activeBaseUrl = `http://127.0.0.1:${port}`;
  const logFd = import_fs3.default.openSync(import_path3.default.join(metaDir, "server.log"), "a");
  serverProcess = (0, import_child_process2.spawn)(process.execPath, [serverEntry], {
    cwd: import_path3.default.dirname(serverEntry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      JOBTRACK_PACKAGED: "electron",
      JOBTRACK_RUNTIME_DIR: runtimeRoot,
      JOBTRACK_DATA_DIR: dataDir,
      JOBTRACK_DESKTOP_CONTROL_URL: controlUrl,
      JOBTRACK_DESKTOP_TOKEN: controlToken
    },
    stdio: ["ignore", logFd, logFd],
    windowsHide: true
  });
  await waitForHealth(port, 45e3);
  const envFile = import_path3.default.join(dataDir, ".env.local");
  const initialUrl = import_fs3.default.existsSync(envFile) ? activeBaseUrl : `${activeBaseUrl}/setup`;
  scheduler = new DesktopScheduler({
    runtimeRoot,
    dataDir,
    onStateChange: () => trayHandle?.refresh()
  });
  scheduler.start();
  trayHandle = createDesktopTray({
    assetsDir: getAssetsDir(),
    scheduler,
    onOpenWindow: () => showMainWindow(),
    onQuit: () => {
      isQuitting = true;
      import_electron3.app.quit();
    }
  });
  initDesktopUpdater();
  mainWindow = createWindow(initialUrl, !startHidden);
  import_electron3.ipcMain.handle(
    "jobtrack:install-update",
    (event) => downloadAndInstallDesktopUpdate((p) => {
      if (!event.sender.isDestroyed()) event.sender.send("jobtrack:update-progress", p);
    })
  );
  import_electron3.ipcMain.handle("jobtrack:scheduler-status", () => ({
    trayEnabled: scheduler?.isEnabled() ?? true,
    launchAtLogin: import_electron3.app.getLoginItemSettings().openAtLogin
  }));
  import_electron3.ipcMain.handle("jobtrack:set-launch-at-login", (_e, enabled) => {
    import_electron3.app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: ["--hidden"] });
    trayHandle?.refresh();
    return Boolean(enabled);
  });
  import_electron3.ipcMain.handle(
    "jobtrack:run-pipeline",
    () => scheduler?.runPipeline(true) ?? { started: false }
  );
}
var gotLock = import_electron3.app.requestSingleInstanceLock();
if (!gotLock) {
  import_electron3.app.quit();
} else {
  import_electron3.app.on("second-instance", () => {
    showMainWindow();
  });
  import_electron3.app.whenReady().then(() => {
    boot().catch((err) => {
      console.error("[JobTrack Desktop] Boot error:", err);
      isQuitting = true;
      import_electron3.app.quit();
    });
  });
}
import_electron3.app.on("window-all-closed", () => {
});
import_electron3.app.on("before-quit", () => {
  isQuitting = true;
  scheduler?.stop();
  try {
    controlServer?.close();
  } catch {
  }
  if (serverProcess && !serverProcess.killed) {
    try {
      serverProcess.kill();
    } catch {
    }
  }
});
