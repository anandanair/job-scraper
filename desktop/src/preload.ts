import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("jobtrackDesktop", {
  isDesktop: true,
  installUpdate: (opts?: { version?: string; tag?: string }) =>
    ipcRenderer.invoke("jobtrack:install-update", opts),
  onUpdateProgress: (cb: (p: { percent: number }) => void) => {
    const listener = (_event: unknown, p: { percent: number }) => cb(p);
    ipcRenderer.on("jobtrack:update-progress", listener);
    return () => {
      ipcRenderer.removeListener("jobtrack:update-progress", listener);
    };
  },
  getSchedulerStatus: () => ipcRenderer.invoke("jobtrack:scheduler-status"),
  setLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke("jobtrack:set-launch-at-login", enabled),
  runPipelineNow: () => ipcRenderer.invoke("jobtrack:run-pipeline"),
  /** Brings the main window back (it may be hidden in the tray), e.g. after a notification click. */
  showWindow: () => ipcRenderer.invoke("jobtrack:show-window"),
});
