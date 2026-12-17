import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("jobtrackDesktop", {
  isDesktop: true,
  installUpdate: (opts?: { version?: string; tag?: string }) =>
    ipcRenderer.invoke("jobtrack:install-update", opts),
  getSchedulerStatus: () => ipcRenderer.invoke("jobtrack:scheduler-status"),
  setLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke("jobtrack:set-launch-at-login", enabled),
  runPipelineNow: () => ipcRenderer.invoke("jobtrack:run-pipeline"),
});
