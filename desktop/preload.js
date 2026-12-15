'use strict';
/* 给 index.html 用的接口：window.owDesk。网页靠它判断自己是不是在桌面版里 */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('owDesk', {
  /** 游戏里按 Tab+P 截的图（PNG 字节） */
  onShot: cb => ipcRenderer.on('owpick:shot', (_e, bytes) => cb(bytes)),
  /** 识别完的推荐摘要 → 叠加层 */
  summary: s => ipcRenderer.send('owpick:summary', s),
  /** 网页右下角的提示，也在叠加层上显示一行 */
  toast: msg => ipcRenderer.send('owpick:toast', msg),
  /** 截图里没找到记分板 */
  noBoard: () => ipcRenderer.send('owpick:noboard'),
});
