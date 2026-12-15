'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ov', {
  onData: cb => ipcRenderer.on('overlay:data', (_e, d) => cb(d)),
  onToast: cb => ipcRenderer.on('overlay:toast', (_e, m) => cb(m)),
  /** 进入 / 退出调整位置模式 */
  onAdjust: cb => ipcRenderer.on('overlay:adjust', (_e, on) => cb(on)),
  size: h => ipcRenderer.send('overlay:size', h),
  /** 调整位置：点了“完成”（save=true）或“取消” */
  adjustDone: save => ipcRenderer.send('overlay:adjustDone', save),
});
