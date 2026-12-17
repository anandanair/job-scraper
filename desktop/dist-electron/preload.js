"use strict";

// src/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("jobtrackDesktop", {
  isDesktop: true,
  installUpdate: (opts) => import_electron.ipcRenderer.invoke("jobtrack:install-update", opts),
  onUpdateProgress: (cb) => {
    const listener = (_event, p) => cb(p);
    import_electron.ipcRenderer.on("jobtrack:update-progress", listener);
    return () => {
      import_electron.ipcRenderer.removeListener("jobtrack:update-progress", listener);
    };
  },
  getSchedulerStatus: () => import_electron.ipcRenderer.invoke("jobtrack:scheduler-status"),
  setLaunchAtLogin: (enabled) => import_electron.ipcRenderer.invoke("jobtrack:set-launch-at-login", enabled),
  runPipelineNow: () => import_electron.ipcRenderer.invoke("jobtrack:run-pipeline")
});
