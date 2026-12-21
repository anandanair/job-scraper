import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("shortlistedDesktop", {
  isDesktop: true,
  installUpdate: (opts?: { version?: string; tag?: string }) =>
    ipcRenderer.invoke("shortlisted:install-update", opts),
  onUpdateProgress: (cb: (p: { percent: number }) => void) => {
    const listener = (_event: unknown, p: { percent: number }) => cb(p);
    ipcRenderer.on("shortlisted:update-progress", listener);
    return () => {
      ipcRenderer.removeListener("shortlisted:update-progress", listener);
    };
  },
  getSchedulerStatus: () => ipcRenderer.invoke("shortlisted:scheduler-status"),
  setLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke("shortlisted:set-launch-at-login", enabled),
  runPipelineNow: () => ipcRenderer.invoke("shortlisted:run-pipeline"),
  /** Brings the main window back (it may be hidden in the tray), e.g. after a notification click. */
  showWindow: () => ipcRenderer.invoke("shortlisted:show-window"),
  /** The app's resolved colors, saved so the next launch's loading screen matches (windowTheme.ts). */
  reportTheme: (theme: {
    dark: boolean;
    background: string;
    foreground: string;
    muted: string;
    primary: string;
  }) => ipcRenderer.send("shortlisted:report-theme", theme),
  /** Used only by the startup loading screen (loading/loading.html); main ignores other pages. */
  startup: {
    getState: () => ipcRenderer.invoke("shortlisted:startup-state"),
    onState: (cb: (state: { status: "loading" | "error"; message?: string }) => void) => {
      const listener = (_event: unknown, state: { status: "loading" | "error"; message?: string }) =>
        cb(state);
      ipcRenderer.on("shortlisted:startup-state", listener);
      return () => {
        ipcRenderer.removeListener("shortlisted:startup-state", listener);
      };
    },
    retry: () => ipcRenderer.send("shortlisted:startup-retry"),
    openLog: () => ipcRenderer.send("shortlisted:startup-open-log"),
    quit: () => ipcRenderer.send("shortlisted:startup-quit"),
  },
});
