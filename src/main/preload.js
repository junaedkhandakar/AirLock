const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getInitialData: () => ipcRenderer.invoke('get-initial-data'),
  updateConfig: (config) => ipcRenderer.invoke('update-config'),
  lockNow: () => ipcRenderer.invoke('lock-now'),
  onServerState: (callback) => ipcRenderer.on('server-state', (_, data) => callback(data)),
  onConfigUpdated: (callback) => ipcRenderer.on('config-updated', (_, data) => callback(data))
});
