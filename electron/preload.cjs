const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atomicDesktop', {
  isDesktop: true,
  platform: process.platform,
  getServerInfo: () => ipcRenderer.invoke('atomic:get-server-info'),
  toggleFullscreen: () => ipcRenderer.invoke('atomic:toggle-fullscreen'),
  quitApp: () => ipcRenderer.invoke('atomic:quit'),
});
