'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('setup', {
  defaults: () => ipcRenderer.invoke('setup:defaults'),
  chooseDir: (current) => ipcRenderer.invoke('setup:chooseDir', current),
  install: (opts) => ipcRenderer.invoke('setup:install', opts),
  launch: (p) => ipcRenderer.invoke('setup:launch', p),
  openDir: (p) => ipcRenderer.invoke('setup:openDir', p),
  close: () => ipcRenderer.invoke('setup:close'),
  minimize: () => ipcRenderer.invoke('setup:minimize'),
  onProgress: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('setup:progress', h);
    return () => ipcRenderer.removeListener('setup:progress', h);
  }
});
