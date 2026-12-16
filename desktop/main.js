'use strict';
/* OWPick 桌面版
   - 主窗口是桌面专用的主界面 desktop/app.html（识别、推荐、记录的代码和网页版共用 ../core/）。关掉窗口只是藏起来，后台照样能截图识别
   - 游戏里按住 Tab（打开记分板）再按 I（可以在设置里改）：截下鼠标所在的那块屏幕，交给主界面识别
   - 主界面识别完把“该选谁”的摘要传回来，画在一个透明、置顶、鼠标点不到、录屏截不到的小窗口（悬浮窗）上
   - 托盘图标：打开主界面、立即截图、再看上次推荐、隐藏悬浮窗、调整悬浮窗位置、退出
   只截屏、自己开窗口显示，不读游戏内存、不改游戏文件。游戏要用“无边框窗口”模式，独占全屏时任何窗口都盖不到游戏上 */
const { app, BrowserWindow, Tray, Menu, desktopCapturer, screen, ipcMain, protocol, net, nativeImage, shell, globalShortcut, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..');
const arg = k => (process.argv.find(a=>a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const SELFTEST = !!(arg('selftest') || arg('uishots'));
// 自测时用单独的数据目录，不动你真正的英雄记录和设置。
// 平时固定用 %APPDATA%\owpick-desktop：打包成 OWPick.exe 后程序名变了，也还是读同一份记录、模板和设置
if(SELFTEST) app.setPath('userData', path.join(arg('out') || app.getPath('temp'), 'owpick-selftest-data'));
else app.setPath('userData', path.join(app.getPath('appData'), 'owpick-desktop'));
const SCHEME = 'owpick';
const HOME = `${SCHEME}://app/desktop/app.html`;

/* ---------- 设置（存在用户目录里的 desktop-settings.json） ----------
   pos      悬浮窗位置：left / right / custom（custom 时按显示器记在 spots 里：{显示器 id: {x, y}}，相对显示器工作区左上角）
   scale    悬浮窗大小（0.7 ~ 1.6）   opacity 不透明度（0.4 ~ 1）
   secs     显示多久（秒，0 = 一直显示，到下次截图或按显示 / 隐藏快捷键）
   detail   brief = 精简（地图、胜率、前 3 推荐、换人提示、你的威能）；full = 详细（再加理由、推荐英雄的威能、重点针对、待确认头像数）
   hotkey   截图识别快捷键      toggleKey 显示 / 隐藏悬浮窗快捷键（'' = 不用）
   autoStart 开机自动启动 */
const SET_FILE = path.join(app.getPath('userData'), 'desktop-settings.json');
const DEFAULTS = {pos:'left', spots:{}, scale:1, opacity:1, secs:20, detail:'full', hotkey:'Tab+I', toggleKey:'Tab+K', autoStart:false, welcomed:false};
const settings = Object.assign({}, DEFAULTS, readJson(SET_FILE));
function readJson(f){ try{ return JSON.parse(fs.readFileSync(f, 'utf8')); }catch{ return {}; } }
function saveSettings(){ try{ fs.mkdirSync(path.dirname(SET_FILE), {recursive:true}); fs.writeFileSync(SET_FILE, JSON.stringify(settings, null, 1)); }catch{} }
const HOTKEYS = ['Tab+I', 'Tab+K', 'F7', 'F8', 'F9', 'F10', 'F11'];
// 旧版设置里可能存着已经去掉的键（Tab+P / Tab+O / Tab+L）：换回默认，两个键不能撞
if(!HOTKEYS.includes(settings.hotkey)) settings.hotkey = HOTKEYS.find(k=>k !== settings.toggleKey && k === DEFAULTS.hotkey) || HOTKEYS.find(k=>k !== settings.toggleKey);
if(settings.toggleKey !== '' && !HOTKEYS.includes(settings.toggleKey)) settings.toggleKey = DEFAULTS.toggleKey !== settings.hotkey ? DEFAULTS.toggleKey : '';
const clamp = (v, a, b, d) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;

/* 只开一个：再双击时把主界面拿出来 */
if(!app.requestSingleInstanceLock()){ app.quit(); return; }
app.on('second-instance', ()=>showMain());

/* 网页用自定义协议加载：file:// 下浏览器不让读内置头像模板（tpl/），localStorage 也要一个固定的来源（和以前一样是 owpick://app，老数据还在） */
protocol.registerSchemesAsPrivileged([{scheme:SCHEME, privileges:{standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true}}]);

let main = null, overlay = null, tray = null, quitting = false;
let hideTimer = null, overlayDisplay = null, waiting = false, lastSummary = null, adjusting = false, lastOverlay = null;

function createMain(){
  main = new BrowserWindow({
    width:1360, height:880, minWidth:960, minHeight:600, show:false, title:'OWPick 阵容克制', backgroundColor:'#081221', autoHideMenuBar:true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences:{ preload: path.join(__dirname, 'preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  main.loadURL(HOME);
  main.on('close', e=>{ if(!quitting){ e.preventDefault(); main.hide(); } }); // 关窗口只是藏起来，后台照样能截图识别
  // 页面里的外部链接（补丁说明、数据来源）用系统浏览器打开
  main.webContents.setWindowOpenHandler(({url})=>{ if(/^https?:/.test(url)) shell.openExternal(url); return {action:'deny'}; });
  main.webContents.on('will-navigate', (e, url)=>{ if(!url.startsWith(SCHEME + '://')){ e.preventDefault(); if(/^https?:/.test(url)) shell.openExternal(url); } });
}
function showMain(page){
  if(!main) return;
  if(main.isMinimized()) main.restore(); main.show(); main.focus();
  if(page) main.webContents.send('desk:page', page);
}

/* ---------- 悬浮窗 ---------- */
const OV_W = 340;
function createOverlay(){
  overlay = new BrowserWindow({
    width:OV_W, height:200, show:false, frame:false, transparent:true, resizable:false, movable:false,
    alwaysOnTop:true, skipTaskbar:true, focusable:false, hasShadow:false, fullscreenable:false,
    webPreferences:{ preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);   // 鼠标直接穿过去点到游戏
  overlay.setContentProtection(true);   // 截图 / 录屏时不把悬浮窗自己截进去
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
  overlay.webContents.on('did-finish-load', applyLook);
}
/** 大小 / 透明度立即生效 */
function applyLook(){
  if(!overlay) return;
  overlay.webContents.setZoomFactor(settings.scale);
  overlay.setOpacity(settings.opacity);
}
let lastH = 200;
const curDisplay = () => overlayDisplay || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
/** 悬浮窗默认放在截图那块屏幕的左边（或右边）中间偏上：避开左上的队伍信息、右上的击杀信息和下面的血条技能栏。
   自定义位置按显示器记（换了显示器、分辨率变了也不会跑到屏幕外面） */
function placeOverlay(h){
  if(!overlay) return;
  if(h) lastH = h;
  const d = curDisplay(), wa = d.workArea, w = Math.round(OV_W * settings.scale);
  const hh = Math.max(60, Math.round(lastH * settings.scale));
  let x, y;
  const spot = settings.pos === 'custom' && settings.spots[d.id];
  if(spot){ x = wa.x + spot.x; y = wa.y + spot.y; }
  else{ x = settings.pos === 'right' ? wa.x + wa.width - w - 16 : wa.x + 16; y = wa.y + Math.round(wa.height * 0.22); }
  x = Math.min(Math.max(wa.x, x), wa.x + wa.width - w);
  y = Math.min(Math.max(wa.y, y), wa.y + wa.height - 60);
  overlay.setBounds({x, y, width:w, height:Math.min(hh, wa.y + wa.height - y)});
}
function sendOverlay(data){
  lastOverlay = data;
  overlay.webContents.send('overlay:data', Object.assign({pos:settings.pos === 'right' ? 'right' : 'left', detail:settings.detail, hotkey:hotkeyText, toggleKey:toggleText}, data));
}
function showOverlay(data){
  if(!overlay || adjusting) return;
  sendOverlay(data);
  if(!overlay.isVisible()) overlay.showInactive(); // 不抢游戏的焦点
  overlay.setAlwaysOnTop(true, 'screen-saver');
  clearTimeout(hideTimer);
  const secs = data.kind === 'result' ? settings.secs : data.kind === 'busy' ? 15 : 5;
  if(secs > 0) hideTimer = setTimeout(hideOverlay, secs * 1000);
}
function hideOverlay(){ clearTimeout(hideTimer); waiting = false; if(overlay && overlay.isVisible() && !adjusting) overlay.hide(); }
/** 再看一眼上次的推荐（没有就显示一句提示） */
function showLast(){
  overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
  if(lastSummary) showOverlay({kind:'result', summary:lastSummary});
  else showOverlay({kind:'info', text:`还没有推荐：游戏里按住 Tab 再按 ${hotkeyText.replace('Tab+', '')}`});
}
/** 显示 / 隐藏快捷键 */
function toggleOverlay(){ if(adjusting) return; if(overlay.isVisible()) hideOverlay(); else showLast(); }
/** 调整位置模式：悬浮窗临时可以拖动，拖好点“完成”，位置按显示器记下来 */
function startAdjust(){
  if(!overlay || adjusting) return;
  overlayDisplay = curDisplay();
  if(!lastSummary) sendOverlay({kind:'info', text:'这里会显示推荐'}); else sendOverlay({kind:'result', summary:lastSummary});
  adjusting = true; clearTimeout(hideTimer);
  overlay.webContents.send('overlay:adjust', true);
  overlay.setIgnoreMouseEvents(false);
  overlay.setMovable(true); overlay.setFocusable(true);
  placeOverlay();
  overlay.show(); overlay.focus();
  notifyMain();
}
function endAdjust(save=true){
  if(!adjusting) return;
  if(save){
    const b = overlay.getBounds(), d = screen.getDisplayMatching(b), wa = d.workArea;
    settings.pos = 'custom';
    settings.spots = Object.assign({}, settings.spots, {[d.id]: {x: b.x - wa.x, y: b.y - wa.y}});
    overlayDisplay = d; saveSettings();
  }
  adjusting = false;
  overlay.webContents.send('overlay:adjust', false);
  overlay.setMovable(false); overlay.setFocusable(false);
  overlay.setIgnoreMouseEvents(true);
  overlay.hide();
  placeOverlay();
  notifyMain();
}

/* ---------- 截图 ---------- */
let capturing = false, lastFire = 0;
async function capture(){
  const now = Date.now();
  if(capturing || adjusting || now - lastFire < 800) return;
  capturing = true; lastFire = now;
  try{
    // 游戏里鼠标锁在游戏画面中间，所以截鼠标所在的那块屏幕
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = {width:Math.round(d.size.width * d.scaleFactor), height:Math.round(d.size.height * d.scaleFactor)};
    const srcs = await desktopCapturer.getSources({types:['screen'], thumbnailSize:size});
    const s = srcs.find(x=>String(x.display_id) === String(d.id)) || srcs[0];
    if(!s || s.thumbnail.isEmpty()) throw new Error('没截到屏幕');
    overlayDisplay = d; waiting = true;
    placeOverlay();
    showOverlay({kind:'busy', text:'截好了，识别中…'});
    main.webContents.send('owpick:shot', s.thumbnail.toPNG());
  }catch(e){
    overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
    showOverlay({kind:'error', text:'截图失败：' + e.message});
  }finally{ capturing = false; }
}

/* ---------- 快捷键 ----------
   用 uiohook 只“听”键盘，不拦截：Tab 和 I 照样传给游戏。支持“按住 Tab 再按某个字母”和单独的 F7~F11。
   听不了（极少见）时退回系统快捷键，这时只能用 F 键：截图 F8、显示 / 隐藏 F9 */
let hotkeyText = settings.hotkey, toggleText = settings.toggleKey, hookOk = false, hook = null;
/* 必须用管理员身份启动：游戏以管理员身份运行时，普通权限的程序“听”不到游戏里的按键，快捷键就没反应。
   查法是 net session（只有管理员才能成功）。不是管理员就弹窗说明，然后直接退出。
   自测（--selftest / --uishots）和开发时直接 electron . 运行不检查 */
function isAdminSync(){
  if(process.platform !== 'win32') return true;
  try{ require('child_process').execFileSync('net', ['session'], {windowsHide:true, timeout:5000, stdio:'ignore'}); return true; }catch{ return false; }
}
function parseKey(s){
  const m = /^(Tab\+)?([A-Z]|F\d{1,2})$/.exec(String(s||''));
  return m ? {tab: !!m[1], key: m[2]} : null;
}
function startHotkey(){
  try{
    const { uIOhook, UiohookKey } = require('uiohook-napi');
    hook = {uIOhook, UiohookKey};
    let tab = false;
    uIOhook.on('keydown', e=>{
      if(e.keycode === UiohookKey.Tab){ tab = true; return; }
      if(e.altKey || e.ctrlKey || e.metaKey) return;
      for(const [spec, fn] of [[settings.hotkey, capture], [settings.toggleKey, toggleOverlay]]){
        const k = parseKey(spec);
        if(k && e.keycode === UiohookKey[k.key] && (!k.tab || tab)){ fn(); return; }
      }
    });
    uIOhook.on('keyup', e=>{ if(e.keycode === UiohookKey.Tab) tab = false; });
    uIOhook.start();
    hookOk = true;
    console.log('hotkey ready:', settings.hotkey, settings.toggleKey);
    app.on('will-quit', ()=>{ try{ uIOhook.stop(); }catch{} });
  }catch(e){
    console.error('uiohook 启动失败，改用系统快捷键：', e);
    hookOk = false;
  }
  applyHotkeys();
}
/** 快捷键改了：uiohook 每次按键都读 settings，不用重新注册；退回系统快捷键时才需要 */
function applyHotkeys(){
  if(hookOk){ hotkeyText = settings.hotkey; toggleText = settings.toggleKey; return; }
  globalShortcut.unregisterAll();
  const fkey = (s, d) => /^F\d+$/.test(s) ? s : d;
  hotkeyText = fkey(settings.hotkey, 'F8');
  toggleText = settings.toggleKey ? fkey(settings.toggleKey, 'F9') : '';
  if(toggleText === hotkeyText) toggleText = '';
  try{ globalShortcut.register(hotkeyText, capture); }catch{}
  if(toggleText) try{ globalShortcut.register(toggleText, toggleOverlay); }catch{}
}

/* ---------- 开机自动启动 ---------- */
/* 开机自动启动。打包版必须以管理员身份运行，而 Windows 的“登录项”只会用普通权限启动（会弹窗关掉），
   所以改用任务计划程序：登录时以最高权限运行 OWPick.exe --hidden，不限运行时长、用电池也照常跑。
   同时清掉旧版留下的登录项。开发时还是用登录项 */
const TASK_NAME = 'OWPick';
const psq = s => "'" + String(s).replace(/'/g, "''") + "'";
function applyAutoStart(){
  if(SELFTEST || !app.isPackaged && !process.defaultApp) return;
  if(app.isPackaged && process.platform === 'win32'){
    try{ app.setLoginItemSettings({openAtLogin:false, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args:['--hidden']}); }catch{}
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const ps = settings.autoStart ? [
      `$u = "$env:USERDOMAIN\\$env:USERNAME"`,
      `$a = New-ScheduledTaskAction -Execute ${psq(exe)} -Argument '--hidden'`,
      `$t = New-ScheduledTaskTrigger -AtLogOn -User $u`,
      `$p = New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Highest`,
      `$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries`,
      `Register-ScheduledTask -TaskName ${psq(TASK_NAME)} -Action $a -Trigger $t -Principal $p -Settings $s -Force | Out-Null`,
    ].join('; ') : `Unregister-ScheduledTask -TaskName ${psq(TASK_NAME)} -Confirm:$false -ErrorAction SilentlyContinue`;
    require('child_process').execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], {windowsHide:true, timeout:20000},
      err=>{ if(err) console.error('设置开机启动失败', err.message); });
    return;
  }
  try{
    // 开发时（npx electron .）要把项目目录也传进去，不然开机启动的是空的 Electron
    const args = app.isPackaged ? ['--hidden'] : [path.resolve(__dirname), '--hidden'];
    // 单文件版 OWPick.exe 每次运行会先解压到临时目录，execPath 指向那里；开机启动要指向用户放 OWPick.exe 的位置
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    app.setLoginItemSettings({openAtLogin: !!settings.autoStart, path: exe, args});
  }catch(e){ console.error('设置开机启动失败', e); }
}

/* ---------- 主界面传回来的消息 ---------- */
ipcMain.on('owpick:summary', (_e, msg)=>{
  const s = msg && msg.summary ? msg.summary : msg, shot = !!(msg && msg.shot);
  lastSummary = s;
  if(adjusting){ sendOverlay({kind:'result', summary:s}); return; }
  // 刚截过图在等结果，或者悬浮窗正开着（主界面里改正了识别结果），就更新悬浮窗
  if((waiting && shot) || (overlay && overlay.isVisible() && !waiting)){ waiting = false; showOverlay({kind:'result', summary:s}); }
  tray && trayMenu();
});
ipcMain.on('owpick:toast', (_e, msg)=>{ if(overlay && overlay.isVisible()) overlay.webContents.send('overlay:toast', String(msg)); });
ipcMain.on('owpick:noboard', ()=>{ waiting = false; showOverlay({kind:'error', text:`没找到记分板：按住 Tab 不放，再按 ${hotkeyText.replace('Tab+', '')}`}); });
ipcMain.on('overlay:size', (_e, h)=>placeOverlay(h));
ipcMain.on('overlay:adjustDone', (_e, save)=>endAdjust(save !== false));
/** 给主界面的设置（加上现在实际生效的快捷键） */
const publicSettings = () => Object.assign({}, settings, {hotkeyText, toggleText, hookOk, update, updateState, hotkeys: HOTKEYS, adjusting, version: app.getVersion(), packaged: app.isPackaged});
/* ---------- 检查更新 ----------
   启动后和之后每 6 小时问一次 GitHub 上最新的 Release，比当前版本新就在主界面左上角、设置页和托盘菜单提醒；
   托盘气泡每个新版本只弹一次（记在 settings.notifiedVer）。自测时不查 */
const RELEASE_API = 'https://api.github.com/repos/MiraiQWQ/OWPick/releases/latest';
const RELEASE_PAGE = 'https://github.com/MiraiQWQ/OWPick/releases/latest';
let update = null, updateState = '';   // update = {version, url}；updateState = checking / latest / new / error
const verNum = v => String(v || '').replace(/^v/i, '').split('.').map(n=>parseInt(n, 10) || 0);
/** 版本 a 是否比 b 新（按 主.次.修订 比） */
function newerVer(a, b){
  const x = verNum(a), y = verNum(b);
  for(let i=0;i<3;i++){ if((x[i]||0) !== (y[i]||0)) return (x[i]||0) > (y[i]||0); }
  return false;
}
async function checkUpdate(){
  updateState = 'checking'; notifyMain();
  try{
    const r = await net.fetch(RELEASE_API, {headers:{'Accept':'application/vnd.github+json', 'User-Agent':'OWPick-desktop'}});
    if(!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const v = String(j.tag_name || '').replace(/^v/i, '');
    update = v && newerVer(v, app.getVersion()) ? {version:v, url: /^https:\/\/github\.com\//.test(j.html_url || '') ? j.html_url : RELEASE_PAGE} : null;
    updateState = update ? 'new' : 'latest';
  }catch(e){ console.error('检查更新失败', e.message); updateState = 'error'; }
  notifyMain();
  if(tray) trayMenu();
  if(update && tray && settings.notifiedVer !== update.version){
    settings.notifiedVer = update.version; saveSettings();
    tray.displayBalloon({iconType:'info', title:`OWPick 有新版本 v${update.version}`, content:`你现在用的是 v${app.getVersion()}。点这里打开下载页，下载新的 OWPick.exe 替换旧的就行。`});
  }
  return {state: updateState, update};
}
const openUpdate = ()=>shell.openExternal(update ? update.url : RELEASE_PAGE);
ipcMain.handle('desk:checkUpdate', ()=>checkUpdate());
function notifyMain(){ if(main) main.webContents.send('desk:settings', publicSettings()); }
ipcMain.handle('desk:getSettings', ()=>publicSettings());
ipcMain.handle('desk:setSettings', (_e, patch)=>{
  patch = patch || {};
  if('pos' in patch && ['left','right','custom'].includes(patch.pos)) settings.pos = patch.pos;
  if('scale' in patch) settings.scale = clamp(patch.scale, 0.7, 1.6, 1);
  if('opacity' in patch) settings.opacity = clamp(patch.opacity, 0.4, 1, 1);
  if('secs' in patch && [0, 10, 20, 40].includes(+patch.secs)) settings.secs = +patch.secs;
  if('detail' in patch && ['brief','full'].includes(patch.detail)) settings.detail = patch.detail;
  if('hotkey' in patch && HOTKEYS.includes(patch.hotkey) && patch.hotkey !== settings.toggleKey) settings.hotkey = patch.hotkey;
  if('toggleKey' in patch && (patch.toggleKey === '' || HOTKEYS.includes(patch.toggleKey)) && patch.toggleKey !== settings.hotkey) settings.toggleKey = patch.toggleKey;
  if('autoStart' in patch){ settings.autoStart = !!patch.autoStart; applyAutoStart(); }
  if(patch.resetSpot){ settings.spots = {}; if(settings.pos === 'custom') settings.pos = 'left'; }
  saveSettings(); applyHotkeys(); applyLook();
  // 悬浮窗开着就马上按新设置重画（位置、大小、精简 / 详细）
  if(overlay && overlay.isVisible()){ placeOverlay(); if(lastOverlay) sendOverlay(lastOverlay); }
  if(tray){ trayMenu(); tray.setToolTip(`OWPick：游戏里按住 Tab 再按 ${hotkeyText.replace('Tab+', '')}`); }
  notifyMain();
  return publicSettings();
});
ipcMain.on('desk:capture', ()=>capture());
ipcMain.on('desk:preview', ()=>showLast());
ipcMain.on('desk:adjust', ()=>startAdjust());
ipcMain.on('desk:hide', ()=>hideOverlay());

/* ---------- 托盘 ---------- */
function trayMenu(){
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(update ? [{label:`有新版本 v${update.version}：打开下载页`, click: openUpdate}, {type:'separator'}] : []),
    {label:'打开主界面', click: ()=>showMain()},
    {label:`立即截图识别（游戏里按 ${hotkeyText}）`, click: capture},
    {label:'再看一眼上次的推荐' + (toggleText ? `（${toggleText}）` : ''), enabled: !!lastSummary, click: showLast},
    {label:'隐藏悬浮窗', click: hideOverlay},
    {label:'调整悬浮窗位置…', click: startAdjust},
    {type:'separator'},
    {label:'设置…', click: ()=>showMain('settings')},
    {label:'退出 OWPick', click: ()=>{ quitting = true; app.quit(); }},
  ]));
}
function createTray(){
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({width:16, height:16}));
  tray.setToolTip(`OWPick：游戏里按住 Tab 再按 ${hotkeyText.replace('Tab+', '')}`);
  tray.on('click', ()=>showMain());
  tray.on('balloon-click', ()=>{ if(update) openUpdate(); });
  tray.on('right-click', ()=>{ trayMenu(); tray.popUpContextMenu(); });
  trayMenu();
}

app.whenReady().then(()=>{
  if(app.isPackaged && !SELFTEST && !isAdminSync()){
    dialog.showMessageBoxSync({type:'warning', title:'OWPick', buttons:['知道了'], noLink:true,
      message:'请用管理员身份运行 OWPick',
      detail:'游戏以管理员身份运行时，OWPick 没有管理员权限就听不到游戏里的按键，快捷键会没反应。\n\n请右键 OWPick.exe，选「以管理员身份运行」。'});
    app.quit(); return;
  }
  // owpick://app/xxx → 项目目录里的文件（只允许读项目目录里面的）
  protocol.handle(SCHEME, req=>{
    let p = decodeURIComponent(new URL(req.url).pathname);
    if(!p || p === '/') p = '/desktop/app.html';
    const fp = path.normalize(path.join(ROOT, p));
    if(!fp.startsWith(ROOT + path.sep)) return new Response('Forbidden', {status:403});
    return net.fetch(pathToFileURL(fp).toString());
  });
  createMain(); createOverlay(); createTray(); startHotkey();
  if(settings.autoStart) applyAutoStart();
  screen.on('display-metrics-changed', ()=>{ if(overlay && overlay.isVisible()) placeOverlay(); });
  if(SELFTEST) return;
  setTimeout(checkUpdate, 5000); setInterval(checkUpdate, 6*3600*1000);
  if(process.argv.includes('--hidden')) return; // 开机自动启动：安安静静待在托盘里
  // 手动打开时直接显示主界面（以前只有第一次打开显示，之后缩在托盘里，不直观）
  if(!settings.welcomed){ settings.welcomed = true; saveSettings(); }
  main.once('ready-to-show', ()=>showMain());
});
/* ---------- 自测（开发用）----------
   electron . --selftest=截图.png --out=输出目录
     把一张记分板截图当成 Tab+I 截的图传进去，等识别完把悬浮窗存成 overlay-result.png（详细）和 overlay-brief.png（精简）；
     再真的截一次当前屏幕（没有记分板，应该提示“没找到记分板”），存成 overlay-noboard.png，然后退出
   electron . --uishots=截图.png --out=输出目录
     识别一张截图、检查一次更新后，把主界面每一页存成 app-<页名>.png，再存一张调整位置模式的悬浮窗 overlay-adjust.png */
const snapOv = async (out, name) => { const img = await overlay.webContents.capturePage(); fs.writeFileSync(path.join(out, name), img.toPNG()); console.log('SELFTEST saved', path.join(out, name), JSON.stringify(overlay.getBounds())); };
const waitShot = () => new Promise(res=>{ const f = (_e, m)=>{ if(m && m.shot){ ipcMain.removeListener('owpick:summary', f); res(m.summary); } }; ipcMain.on('owpick:summary', f); });
if(arg('selftest')){
  const out = arg('out') || app.getPath('temp');
  app.whenReady().then(()=>main.webContents.once('did-finish-load', ()=>setTimeout(async ()=>{
    overlayDisplay = screen.getPrimaryDisplay(); waiting = true;
    showOverlay({kind:'busy', text:'截好了，识别中…'});
    main.webContents.send('owpick:shot', fs.readFileSync(arg('selftest')));
    const s = await waitShot();
    console.log('SELFTEST summary', JSON.stringify(s));
    await new Promise(r=>setTimeout(r, 1500));
    await snapOv(out, 'overlay-result.png');
    settings.detail = 'brief'; sendOverlay({kind:'result', summary:s});
    await new Promise(r=>setTimeout(r, 800));
    await snapOv(out, 'overlay-brief.png');
    settings.detail = 'full';
    lastFire = 0; await capture();
    setTimeout(async ()=>{ await snapOv(out, 'overlay-noboard.png'); quitting = true; app.quit(); }, 4000);
  }, 3000)));
}
if(arg('uishots')){
  const out = arg('out') || app.getPath('temp');
  app.whenReady().then(()=>main.webContents.once('did-finish-load', ()=>setTimeout(async ()=>{
    main.show();
    overlayDisplay = screen.getPrimaryDisplay();
    main.webContents.send('owpick:shot', fs.readFileSync(arg('uishots')));
    await waitShot();
    console.log('UISHOT update', JSON.stringify(await checkUpdate()));   // 截图里也能看到检查更新的结果
    await new Promise(r=>setTimeout(r, 2500));
    for(const page of ['game', 'pool', 'history', 'settings', 'help']){
      main.webContents.send('desk:page', page);
      await new Promise(r=>setTimeout(r, 900));
      const img = await main.webContents.capturePage();
      fs.writeFileSync(path.join(out, `app-${page}.png`), img.toPNG());
      console.log('UISHOT saved', page);
    }
    startAdjust();
    await new Promise(r=>setTimeout(r, 1200));
    await snapOv(out, 'overlay-adjust.png');
    endAdjust(false);
    quitting = true; app.quit();
  }, 3000)));
}
app.on('before-quit', ()=>{ quitting = true; });
app.on('window-all-closed', e=>e.preventDefault?.()); // 只剩托盘时不退出
