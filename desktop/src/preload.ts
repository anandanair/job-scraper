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
});
