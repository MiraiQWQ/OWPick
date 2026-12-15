'use strict';
/* OWPick 桌面版
   - 后台开着一个看不见的窗口，里面就是 ../index.html（识别、推荐的代码全部复用网页的）
   - 游戏里按住 Tab（打开记分板）再按 P：截下鼠标所在的那块屏幕，传给网页识别
   - 网页识别完把“该选谁”的摘要传回来，画在一个透明、置顶、鼠标点不到的小窗口（叠加层）上
   - 托盘图标：打开主界面（改正识别结果、管理英雄池）、叠加层位置和显示时长、退出
   只截屏、自己开窗口显示，不读游戏内存、不改游戏文件。游戏要用“无边框窗口”模式，独占全屏时任何窗口都盖不到游戏上 */
const { app, BrowserWindow, Tray, Menu, desktopCapturer, screen, ipcMain, protocol, net, nativeImage, shell, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..');
const arg = k => (process.argv.find(a=>a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
// 自测时用单独的数据目录，不动你真正的英雄记录和设置
if(arg('selftest')) app.setPath('userData', path.join(arg('out') || app.getPath('temp'), 'owpick-selftest-data'));
const SCHEME = 'owpick';
const HOME = `${SCHEME}://app/index.html`;

/* ---------- 设置（存在用户目录里） ---------- */
const SET_FILE = path.join(app.getPath('userData'), 'desktop-settings.json');
const settings = Object.assign({pos:'left', secs:20, welcomed:false}, readJson(SET_FILE));
function readJson(f){ try{ return JSON.parse(fs.readFileSync(f, 'utf8')); }catch{ return {}; } }
function saveSettings(){ try{ fs.mkdirSync(path.dirname(SET_FILE), {recursive:true}); fs.writeFileSync(SET_FILE, JSON.stringify(settings, null, 1)); }catch{} }

/* 只开一个：再双击时把主界面拿出来 */
if(!app.requestSingleInstanceLock()){ app.quit(); return; }
app.on('second-instance', ()=>showMain());

/* 网页用自定义协议加载：file:// 下浏览器不让读内置头像模板（tpl/），localStorage 也要一个固定的来源 */
protocol.registerSchemesAsPrivileged([{scheme:SCHEME, privileges:{standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true}}]);

let main = null, overlay = null, tray = null, quitting = false;
let hideTimer = null, overlayDisplay = null, waiting = false, lastSummary = null;

function createMain(){
  main = new BrowserWindow({
    width:1440, height:900, show:false, title:'OWPick 阵容克制', backgroundColor:'#0f141c', autoHideMenuBar:true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences:{ preload: path.join(__dirname, 'preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  main.loadURL(HOME);
  main.on('close', e=>{ if(!quitting){ e.preventDefault(); main.hide(); } }); // 关窗口只是藏起来，后台照样能 Tab+P
  // 页面里的外部链接（补丁说明、数据来源）用系统浏览器打开
  main.webContents.setWindowOpenHandler(({url})=>{ if(/^https?:/.test(url)) shell.openExternal(url); return {action:'deny'}; });
  main.webContents.on('will-navigate', (e, url)=>{ if(!url.startsWith(SCHEME + '://')){ e.preventDefault(); if(/^https?:/.test(url)) shell.openExternal(url); } });
}
function showMain(){ if(!main) return; if(main.isMinimized()) main.restore(); main.show(); main.focus(); }

function createOverlay(){
  overlay = new BrowserWindow({
    width:340, height:200, show:false, frame:false, transparent:true, resizable:false, movable:false,
    alwaysOnTop:true, skipTaskbar:true, focusable:false, hasShadow:false, fullscreenable:false,
    webPreferences:{ preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);   // 鼠标直接穿过去点到游戏
  overlay.setContentProtection(true);   // 截图时不把叠加层自己截进去
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
}
/** 叠加层放在截图那块屏幕的左边（或右边）中间偏上：避开左上的队伍信息、右上的击杀信息和下面的血条技能栏 */
function placeOverlay(h){
  if(!overlay || !overlayDisplay) return;
  const wa = overlayDisplay.workArea, w = 340;
  const x = settings.pos === 'right' ? wa.x + wa.width - w - 16 : wa.x + 16;
  const y = wa.y + Math.round(wa.height * 0.22);
  overlay.setBounds({x, y, width:w, height:Math.max(60, Math.min(Math.round(h), wa.height - (y - wa.y) - 40))});
}
function showOverlay(data){
  if(!overlay) return;
  overlay.webContents.send('overlay:data', Object.assign({pos:settings.pos}, data));
  if(!overlay.isVisible()) overlay.showInactive(); // 不抢游戏的焦点
  overlay.setAlwaysOnTop(true, 'screen-saver');
  clearTimeout(hideTimer);
  const secs = data.kind === 'result' ? settings.secs : data.kind === 'busy' ? 15 : 5;
  if(secs > 0) hideTimer = setTimeout(hideOverlay, secs * 1000);
}
function hideOverlay(){ clearTimeout(hideTimer); waiting = false; if(overlay && overlay.isVisible()) overlay.hide(); }

/* ---------- 截图 ---------- */
let capturing = false, lastFire = 0;
async function capture(){
  const now = Date.now();
  if(capturing || now - lastFire < 800) return;
  capturing = true; lastFire = now;
  try{
    // 游戏里鼠标锁在游戏画面中间，所以截鼠标所在的那块屏幕
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = {width:Math.round(d.size.width * d.scaleFactor), height:Math.round(d.size.height * d.scaleFactor)};
    const srcs = await desktopCapturer.getSources({types:['screen'], thumbnailSize:size});
    const s = srcs.find(x=>String(x.display_id) === String(d.id)) || srcs[0];
    if(!s || s.thumbnail.isEmpty()) throw new Error('没截到屏幕');
    overlayDisplay = d; waiting = true;
    showOverlay({kind:'busy', text:'截好了，识别中…'});
    main.webContents.send('owpick:shot', s.thumbnail.toPNG());
  }catch(e){
    overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
    showOverlay({kind:'error', text:'截图失败：' + e.message});
  }finally{ capturing = false; }
}

/* ---------- 快捷键：按住 Tab 再按 P ----------
   用 uiohook 只“听”键盘，不拦截：Tab 和 P 照样传给游戏。听不了（极少见）时退回 F8 */
let hotkeyText = 'Tab+P';
function startHotkey(){
  try{
    const { uIOhook, UiohookKey } = require('uiohook-napi');
    let tab = false;
    uIOhook.on('keydown', e=>{
      if(e.keycode === UiohookKey.Tab) tab = true;
      else if(e.keycode === UiohookKey.P && tab && !e.altKey && !e.ctrlKey) capture();
    });
    uIOhook.on('keyup', e=>{ if(e.keycode === UiohookKey.Tab) tab = false; });
    uIOhook.start();
    console.log('hotkey ready: Tab+P');
    app.on('will-quit', ()=>{ try{ uIOhook.stop(); }catch{} });
  }catch(e){
    console.error('uiohook 启动失败，改用 F8：', e);
    hotkeyText = 'F8';
    globalShortcut.register('F8', capture);
  }
}

/* ---------- 网页传回来的消息 ---------- */
ipcMain.on('owpick:summary', (_e, s)=>{
  lastSummary = s;
  // 刚截过图在等结果，或者叠加层正开着（主界面里改正了识别结果），就更新叠加层
  if(waiting || (overlay && overlay.isVisible())){ waiting = false; showOverlay({kind:'result', summary:s}); }
});
ipcMain.on('owpick:toast', (_e, msg)=>{ if(overlay && overlay.isVisible()) overlay.webContents.send('overlay:toast', String(msg)); });
ipcMain.on('owpick:noboard', ()=>{ waiting = false; showOverlay({kind:'error', text:'没找到记分板：按住 Tab 不放，再按 P'}); });
ipcMain.on('overlay:size', (_e, h)=>placeOverlay(h));

/* ---------- 托盘 ---------- */
function trayMenu(){
  const radio = (label, key, val) => ({label, type:'radio', checked: settings[key] === val, click: ()=>{ settings[key] = val; saveSettings(); if(key === 'pos' && overlay.isVisible() && lastSummary) showOverlay({kind:'result', summary:lastSummary}); }});
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'打开主界面（改正识别、管理英雄池）', click: showMain},
    {label:`现在截图识别（游戏里按 ${hotkeyText}）`, click: capture},
    {label:'再看一眼上次的推荐', enabled: !!lastSummary, click: ()=>{ overlayDisplay = overlayDisplay || screen.getPrimaryDisplay(); showOverlay({kind:'result', summary:lastSummary}); }},
    {label:'隐藏叠加层', click: hideOverlay},
    {type:'separator'},
    {label:'叠加层位置', submenu:[radio('屏幕左边', 'pos', 'left'), radio('屏幕右边', 'pos', 'right')]},
    {label:'显示多久', submenu:[radio('10 秒', 'secs', 10), radio('20 秒', 'secs', 20), radio('40 秒', 'secs', 40), radio('一直显示（到下次截图）', 'secs', 0)]},
    {type:'separator'},
    {label:'退出 OWPick', click: ()=>{ quitting = true; app.quit(); }},
  ]));
}
function createTray(){
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({width:16, height:16}));
  tray.setToolTip(`OWPick：游戏里按住 Tab 再按 P`);
  tray.on('click', showMain);
  tray.on('right-click', ()=>{ trayMenu(); tray.popUpContextMenu(); });
  trayMenu();
}

app.whenReady().then(()=>{
  // owpick://app/xxx → 项目目录里的文件（只允许读项目目录里面的）
  protocol.handle(SCHEME, req=>{
    let p = decodeURIComponent(new URL(req.url).pathname);
    if(!p || p === '/') p = '/index.html';
    const fp = path.normalize(path.join(ROOT, p));
    if(!fp.startsWith(ROOT + path.sep)) return new Response('Forbidden', {status:403});
    return net.fetch(pathToFileURL(fp).toString());
  });
  createMain(); createOverlay(); createTray(); startHotkey();
  if(arg('selftest')) return;
  if(!settings.welcomed || process.argv.includes('--show')){ settings.welcomed = true; saveSettings(); main.once('ready-to-show', showMain); }
  else tray.displayBalloon({iconType:'info', title:'OWPick 在后台运行', content:`游戏里按住 Tab 打开记分板，再按 ${hotkeyText}，推荐会显示在游戏画面${settings.pos === 'right' ? '右' : '左'}边。点托盘图标打开主界面。`});
});
/* ---------- 自测（开发用）----------
   electron . --selftest=截图.png --out=输出目录
   把一张记分板截图当成 Tab+P 截的图传进去，等识别完把叠加层存成 overlay-result.png；
   再真的截一次当前屏幕（没有记分板，应该提示“没找到记分板”），存成 overlay-noboard.png，然后退出 */
if(arg('selftest')){
  const out = arg('out') || app.getPath('temp');
  const snap = async name => { const img = await overlay.webContents.capturePage(); fs.writeFileSync(path.join(out, name), img.toPNG()); console.log('SELFTEST saved', path.join(out, name), overlay.getBounds()); };
  app.whenReady().then(()=>main.webContents.once('did-finish-load', ()=>setTimeout(()=>{
    overlayDisplay = screen.getPrimaryDisplay(); waiting = true;
    showOverlay({kind:'busy', text:'截好了，识别中…'});
    main.webContents.send('owpick:shot', fs.readFileSync(arg('selftest')));
    ipcMain.once('owpick:summary', (_e, s)=>{
      console.log('SELFTEST summary', JSON.stringify(s));
      setTimeout(async ()=>{
        await snap('overlay-result.png');
        await capture();
        setTimeout(async ()=>{ await snap('overlay-noboard.png'); quitting = true; app.quit(); }, 4000);
      }, 1500);
    });
  }, 3000)));
}
app.on('before-quit', ()=>{ quitting = true; });
app.on('window-all-closed', e=>e.preventDefault?.()); // 只剩托盘时不退出
