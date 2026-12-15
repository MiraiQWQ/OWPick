'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ov', {
  onData: cb => ipcRenderer.on('overlay:data', (_e, d) => cb(d)),
  onToast: cb => ipcRenderer.on('overlay:toast', (_e, m) => cb(m)),
  size: h => ipcRenderer.send('overlay:size', h),
});
