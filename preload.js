'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('spark', {
  info: () => invoke('app:info'),
  minimize: () => invoke('win:minimize'),
  toggleMaximize: () => invoke('win:toggleMax'),
  close: () => invoke('win:close'),
  isMaximized: () => invoke('win:isMax'),
  onWindowState: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('win:state', handler);
    return () => ipcRenderer.removeListener('win:state', handler);
  },
  detectLtspice: () => invoke('ltspice:detect'),
  runLtspice: (payload) => invoke('ltspice:run', payload),
  listProjects: () => invoke('project:list'),
  loadProject: (id) => invoke('project:load', id),
  saveProject: (project) => invoke('project:save', project),
  deleteProject: (id) => invoke('project:delete', id),
  openFile: (opts) => invoke('dialog:openFile', opts),
  chooseDir: (opts) => invoke('dialog:chooseDir', opts),
  readText: (path) => invoke('file:readText', path),
  saveText: (payload) => invoke('export:saveText', payload),
  saveBinary: (payload) => invoke('export:saveBinary', payload),
  saveMany: (payload) => invoke('export:saveMany', payload),
  openExternal: (url) => invoke('shell:openExternal', url),
  openPath: (path) => invoke('shell:openPath', path)
});
