'use strict';
/* 给 desktop/app.html 用的接口：window.owDesk */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('owDesk', {
  /** 游戏里按快捷键截的图（PNG 字节） */
  onShot: cb => ipcRenderer.on('owpick:shot', (_e, bytes) => cb(bytes)),
  /** 推荐摘要 → 悬浮窗。shot = 这是刚截的那张图识别完的结果 */
  summary: (s, shot=false) => ipcRenderer.send('owpick:summary', {summary:s, shot}),
  /** 主界面的提示，也在悬浮窗上显示一行 */
  toast: msg => ipcRenderer.send('owpick:toast', msg),
  /** 截图里没找到记分板 */
  noBoard: () => ipcRenderer.send('owpick:noboard'),
  /** 桌面版设置（desktop-settings.json）：读 / 改（patch 只放要改的字段），改完返回新的 */
  getSettings: () => ipcRenderer.invoke('desk:getSettings'),
  setSettings: patch => ipcRenderer.invoke('desk:setSettings', patch),
  onSettings: cb => ipcRenderer.on('desk:settings', (_e, s) => cb(s)),
  /** 立即检查更新，返回 {state, update: {version, url} | null}。
     state：checking / latest / available（有新版，点了就能下载并更新）/ downloading（下载中）/ downloaded（下好了，正在重启安装）/ new（只能去下载页）/ error */
  checkUpdate: () => ipcRenderer.invoke('desk:checkUpdate'),
  /** 下载并更新：下好后自动重启装好（只能去下载页时打开下载页） */
  installUpdate: () => ipcRenderer.send('desk:installUpdate'),
  /** 打开 Release 下载页（手动下载安装包） */
  openUpdate: () => ipcRenderer.send('desk:openUpdate'),
  /** 托盘菜单要求切到某一页 */
  onPage: cb => ipcRenderer.on('desk:page', (_e, p) => cb(p)),
  /** 立即截图 / 预览悬浮窗 / 调整悬浮窗位置 / 隐藏悬浮窗 */
  capture: () => ipcRenderer.send('desk:capture'),
  readClipboardImage: () => ipcRenderer.invoke('desk:readClipboardImage'),
  preview: () => ipcRenderer.send('desk:preview'),
  adjust: () => ipcRenderer.send('desk:adjust'),
  hideOverlay: () => ipcRenderer.send('desk:hide'),
  openStream: () => ipcRenderer.send('desk:stream'),
});
