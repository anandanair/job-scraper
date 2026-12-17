"use strict";

// src/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("jobtrackDesktop", {
  isDesktop: true,
  installUpdate: (opts) => import_electron.ipcRenderer.invoke("jobtrack:install-update", opts),
  getSchedulerStatus: () => import_electron.ipcRenderer.invoke("jobtrack:scheduler-status"),
  setLaunchAtLogin: (enabled) => import_electron.ipcRenderer.invoke("jobtrack:set-launch-at-login", enabled),
  runPipelineNow: () => import_electron.ipcRenderer.invoke("jobtrack:run-pipeline")
});
