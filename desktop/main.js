'use strict';
/* OWPick 桌面版
   - 主窗口是桌面专用的主界面 desktop/app.html（识别、推荐、记录的代码和网页版共用 ../core/）。关掉窗口只是藏起来，后台照样能截图识别
   - 游戏里按住 Tab（打开记分板）再按 I（可以在设置里改）：截下鼠标所在的那块屏幕，交给主界面识别
   - 主界面识别完把“该选谁”的摘要传回来，画在一个透明、置顶、鼠标点不到、可选是否允许录屏的小窗口（悬浮窗）上
   - 托盘图标：打开主界面、立即截图、再看上次推荐、隐藏悬浮窗、调整悬浮窗位置、退出
   只截屏、自己开窗口显示，不读游戏内存、不改游戏文件。游戏要用“无边框窗口”模式，独占全屏时任何窗口都盖不到游戏上
   发布形式：安装包 OWPick-Setup-版本号.exe（NSIS 安装向导，中文界面，可以自己选安装位置，默认 %LOCALAPPDATA%\Programs\owpick-desktop；
     选的文件夹名里没有 owpick-desktop 时会自动在后面加一层，卸载不会误删别的文件。不用管理员就能装，建桌面和开始菜单快捷方式）。
   程序本身的清单写了“需要管理员”（requireAdministrator），双击时 Windows 自己弹确认框。
   有新版本时只提示，用户点「下载并更新」才用 electron-updater 下载，下好后自动重启装好（见下面“检查更新”）。
   1.2.3 及以前是便携单文件 OWPick.exe（每次启动先解压到临时目录，很慢），现在不再发这种了 */
const { app, BrowserWindow, Tray, Menu, desktopCapturer, screen, clipboard, ipcMain, protocol, net, nativeImage, shell, globalShortcut, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..');
const arg = k => (process.argv.find(a=>a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const SELFTEST = !!(arg('selftest') || arg('uishots'));
// 自测时用单独的数据目录，不动你真正的英雄记录和设置。
// 平时固定用 %APPDATA%\owpick-desktop：打包后程序名变了、从便携版换成安装版，也还是读同一份记录、模板和设置（卸载时也不删）
if(SELFTEST) app.setPath('userData', path.join(arg('out') || app.getPath('temp'), 'owpick-selftest-data'));
else app.setPath('userData', path.join(app.getPath('appData'), 'owpick-desktop'));
const SCHEME = 'owpick';
const HOME = `${SCHEME}://app/desktop/app.html`;

/* ---------- 设置（存在用户目录里的 desktop-settings.json） ----------
   pos      悬浮窗位置：left / right / custom（custom 时按显示器记在 spots 里：{显示器 id: {x, y}}，相对显示器工作区左上角）
   scale    悬浮窗大小（0.7 ~ 1.6）   opacity 不透明度（0.4 ~ 1）
   secs     显示多久（秒，0 = 一直显示，到下次截图或按显示 / 隐藏快捷键）
   detail   brief = 精简（前三个英雄名、你的威能）；full = 详细（再加理由、推荐英雄的威能、重点针对、待确认头像数）
   hotkey   截图识别快捷键      toggleKey 显示 / 隐藏悬浮窗快捷键（'' = 不用）
   captureOverlay 允许直播与录屏捕获悬浮窗（默认关）
   autoStart 开机自动启动（默认关）   gameStart 启动游戏时自动启动（默认开，Windows 安装版） */
const SET_FILE = path.join(app.getPath('userData'), 'desktop-settings.json');
const {counterKeys,nextSlot} = require('./counter-keys');
const DEFAULTS = {pos:'left', spots:{}, scale:1, opacity:1, secs:20, detail:'full', theme:'light', captureOverlay:false, hotkey:'Tab+I', toggleKey:'Tab+K', counterMode:'direct', autoStart:false, gameStart:true, welcomed:false};
const settings = Object.assign({}, DEFAULTS, readJson(SET_FILE));
// 旧版只有开关，尊重已关闭的设置。
if(settings.counterKeys===false) settings.counterMode='off';
delete settings.counterKeys;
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

let main = null, overlay = null, streamWindow = null, tray = null, quitting = false;
let streamReady = false, streamLast = null;
let pendingCounter = 0;
let hideTimer = null, overlayDisplay = null, waiting = false, lastSummary = null, adjusting = false, lastOverlay = null;

function createMain(){
  main = new BrowserWindow({
    width:1360, height:880, minWidth:960, minHeight:600, show:false, title:'OWPick 阵容克制', backgroundColor:settings.theme === 'dark' ? '#0d131d' : '#f2f5f9', autoHideMenuBar:true,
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
    width:OV_W, height:200, title:'OWPick 悬浮窗', show:false, frame:false, transparent:true, resizable:false, movable:false,
    alwaysOnTop:true, skipTaskbar:true, focusable:false, hasShadow:false, fullscreenable:false,
    webPreferences:{ preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);   // 鼠标直接穿过去点到游戏
  overlay.setContentProtection(settings.captureOverlay !== true);   // 默认不让其他软件捕获
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
  overlay.webContents.on('did-finish-load', applyLook);
}
/** 大小 / 透明度 / 录屏可见性立即生效 */
function applyLook(){
  if(!overlay) return;
  placeOverlay();
  overlay.setOpacity(settings.opacity);
  overlay.setContentProtection(settings.captureOverlay !== true);
}
let lastH = 200, appliedZoom = null;
const curDisplay = () => {
  // Electron 的 Display 对象在分辨率/DPI 变化后可能已经过期，按 id 取最新工作区。
  if(overlayDisplay){
    const all = screen.getAllDisplays?.();
    if(!all) return overlayDisplay;
    const current = all.find(d=>d.id===overlayDisplay.id);
    if(current) return current;
  }
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
};
/** 先计算完整尺寸，再限制位置；若整个面板比工作区还高，临时等比缩小，
   不改变用户保存的大小或位置。内容变短时会回到原来的锚点与大小。 */
function placeOverlay(h){
  if(!overlay) return;
  if(Number.isFinite(h) && h>0) lastH = Math.ceil(h);
  const dragging = adjusting && typeof screen.getDisplayMatching==='function';
  const current = dragging ? overlay.getBounds() : null;
  const d = dragging ? screen.getDisplayMatching(current) : curDisplay(), wa = d.workArea;
  if(wa.width<=0 || wa.height<=0) return;
  const requested = clamp(settings.scale,.7,1.6,1);
  const zoom = Math.min(requested, wa.width/OV_W, wa.height/lastH);
  if(appliedZoom!==zoom){ overlay.webContents.setZoomFactor(zoom); appliedZoom=zoom; }
  const w = Math.min(wa.width, Math.max(1,Math.ceil(OV_W*zoom)));
  const hh = Math.min(wa.height, Math.max(60,Math.ceil(lastH*zoom)));
  let x, y;
  const spot = settings.pos === 'custom' && settings.spots?.[d.id];
  if(current){ x=current.x; y=current.y; }
  else if(spot){ x = wa.x + spot.x; y = wa.y + spot.y; }
  else{ x = settings.pos === 'right' ? wa.x + wa.width - w - 16 : wa.x + 16; y = wa.y + Math.round(wa.height * 0.22); }
  x = Math.min(Math.max(wa.x, Math.round(x)), wa.x + wa.width - w);
  y = Math.min(Math.max(wa.y, Math.round(y)), wa.y + wa.height - hh);
  overlay.setBounds({x, y, width:w, height:hh});
}
function sendOverlay(data){
  lastOverlay = data;
  overlay.webContents.send('overlay:data', Object.assign({pos:settings.pos === 'right' ? 'right' : 'left', detail:settings.detail, hotkey:hotkeyText, toggleKey:toggleText}, data));
}
function showOverlay(data, fromCapture=false){
  if(!overlay || adjusting || (capturing && !fromCapture)) return;
  sendOverlay(data);
  if(!overlay.isVisible()) overlay.showInactive(); // 不抢游戏的焦点
  overlay.setAlwaysOnTop(true, 'screen-saver');
  clearTimeout(hideTimer);
  const secs = data.kind === 'result' ? settings.secs : data.kind === 'busy' ? 15 : 5;
  if(secs > 0) hideTimer = setTimeout(hideOverlay, secs * 1000);
}
function hideOverlay(){ pendingCounter = 0; clearTimeout(hideTimer); waiting = false; if(overlay && overlay.isVisible() && !adjusting) overlay.hide(); }
/** 再看一眼上次的推荐（没有就显示一句提示） */
function showLast(){
  overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
  if(lastSummary) showOverlay({kind:'result', summary:lastSummary});
  else showOverlay({kind:'info', text:`还没有推荐：游戏里按住 Tab 再按 ${hotkeyText.replace('Tab+', '')}`});
}
function showCounter(key){
  const cycle=settings.counterMode==='cycle';
  if(settings.counterMode==='off' || (cycle && key!==1) || !overlay || adjusting || main?.isFocused()) return;
  if(capturing || waiting){ pendingCounter=key; return; }
  if(key>(lastSummary?.mode || 6)) return;
  overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
  if(!lastSummary?.enemies.length){
    showOverlay({kind:'info', text:'请先打开记分板，按 '+hotkeyText+' 识别敌方阵容'});
    return;
  }
  const current=overlay.isVisible() ? (lastOverlay?.slot || 0) : 0;
  const {counters}=lastSummary;
  const slot=cycle ? nextSlot(counters,current) : key;
  showOverlay({kind:'result',summary:lastSummary,slot,cycle});
}
/** 显示 / 隐藏快捷键 */
function toggleOverlay(){ if(adjusting || capturing) return; if(overlay.isVisible()) hideOverlay(); else showLast(); }
/** 调整位置模式：悬浮窗临时可以拖动，拖好点“完成”，位置按显示器记下来 */
function startAdjust(){
  if(!overlay || adjusting || capturing) return;
  overlayDisplay = curDisplay();
  if(!lastSummary) sendOverlay({kind:'info', text:'这里会显示推荐'}); else sendOverlay({kind:'result', summary:lastSummary});
  placeOverlay();
  adjusting = true; clearTimeout(hideTimer);
  overlay.webContents.send('overlay:adjust', true);
  overlay.setIgnoreMouseEvents(false);
  overlay.setMovable(true); overlay.setFocusable(true);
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

/* ---------- 独立直播捕获窗口 ----------
   普通、有标题、实色背景的窗口，给 OBS 等“窗口捕获”单独添加。
   它不置顶、不抢焦点、不随游戏悬浮窗的计时器关闭；关掉窗口即可停止输出。 */
function renderStream(){
  if(!streamWindow || streamWindow.isDestroyed() || !streamReady) return;
  const data = streamLast || {kind:'info', text:'等待识别：游戏里打开记分板并使用截图快捷键'};
  streamWindow.webContents.send('overlay:data', Object.assign({pos:'left', detail:settings.detail, hotkey:hotkeyText, toggleKey:toggleText}, data));
}
function sendStream(data){ streamLast = data; renderStream(); }
function openStreamWindow(){
  if(streamWindow && !streamWindow.isDestroyed()){
    if(streamWindow.isMinimized()) streamWindow.restore();
    streamWindow.showInactive();
    renderStream();
    return;
  }
  streamReady = false;
  const win = new BrowserWindow({
    width:OV_W, height:600, useContentSize:true, minWidth:280, minHeight:200,
    show:false, title:'OWPick 直播画面', backgroundColor:'#0d1119', autoHideMenuBar:true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences:{ preload:path.join(__dirname, 'overlay-preload.js'), contextIsolation:true, nodeIntegration:false, backgroundThrottling:false },
  });
  streamWindow = win;
  win.webContents.on('did-finish-load', ()=>{
    if(streamWindow !== win || win.isDestroyed()) return;
    streamReady = true; renderStream(); win.showInactive();
  });
  win.on('closed', ()=>{ if(streamWindow === win){ streamWindow = null; streamReady = false; } });
  win.loadFile(path.join(__dirname, 'overlay.html'), {query:{stream:'1'}});
}

/* ---------- 截图 ---------- */
let capturing = false, lastFire = 0;
async function capture(){
  const now = Date.now();
  if(capturing || adjusting || now - lastFire < 800) return;
  pendingCounter = 0;
  capturing = true; lastFire = now;
  let hiddenStream = null;
  try{
    // 游戏里鼠标锁在游戏画面中间，所以截鼠标所在的那块屏幕
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = {width:Math.round(d.size.width * d.scaleFactor), height:Math.round(d.size.height * d.scaleFactor)};
    // 允许录屏时，识别自己的截图仍不能包含推荐面板。只暂时隐藏正在截取的显示器上的窗口。
    let hid = false;
    const onTargetDisplay = win=>{
      const b = win.getBounds(), a = d.bounds;
      return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    };
    if(settings.captureOverlay === true && overlay && overlay.isVisible() && onTargetDisplay(overlay)){
      clearTimeout(hideTimer); overlay.hide(); hid = true;
    }
    if(streamWindow && !streamWindow.isDestroyed() && streamWindow.isVisible() && !streamWindow.isMinimized()){
      if(onTargetDisplay(streamWindow)){
        hiddenStream = streamWindow; hiddenStream.hide(); hid = true;
      }
    }
    // 等 Windows 桌面合成更新，避免刚隐藏的窗口仍出现在截图里。
    if(hid) await new Promise(resolve=>setTimeout(resolve, 120));
    const srcs = await desktopCapturer.getSources({types:['screen'], thumbnailSize:size});
    const s = srcs.find(x=>String(x.display_id) === String(d.id)) || srcs[0];
    if(!s || s.thumbnail.isEmpty()) throw new Error('没截到屏幕');
    overlayDisplay = d; waiting = true;
    placeOverlay();
    const busy = {kind:'busy', text:'截好了，识别中…'};
    showOverlay(busy, true); sendStream(busy);
    main.webContents.send('owpick:shot', s.thumbnail.toPNG());
  }catch(e){
    overlayDisplay = overlayDisplay || screen.getPrimaryDisplay();
    pendingCounter = 0; waiting = false;
    const error = {kind:'error', text:'截图失败：' + e.message};
    showOverlay(error, true); sendStream(error);
  }finally{
    if(hiddenStream && streamWindow === hiddenStream && !hiddenStream.isDestroyed()) hiddenStream.showInactive();
    capturing = false;
  }
}

/* ---------- 快捷键 ----------
   用 uiohook 只“听”键盘，不拦截：Tab 和 I 照样传给游戏。支持“按住 Tab 再按某个字母”和单独的 F7~F11。
   听不了（极少见）时退回系统快捷键，这时只能用 F 键：截图 F8、显示 / 隐藏 F9 */
let hotkeyText = settings.hotkey, toggleText = settings.toggleKey, hookOk = false, hook = null;
/* 必须用管理员身份启动：游戏以管理员身份运行时，普通权限的程序“听”不到游戏里的按键，快捷键就没反应。
   打包时清单里写了 requireAdministrator，双击时 Windows 会自己弹“是否允许”的确认框，点“是”就是管理员。
   这里再查一遍当兜底（比如有人关了 UAC、用别的办法降权启动）：查法是 net session（只有管理员才能成功），不是管理员就弹窗说明，然后直接退出。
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
    const counters = counterKeys(UiohookKey);
    let tab = false;
    uIOhook.on('keydown', e=>{
      const slot=counters.down(e);
      if(slot){ showCounter(slot); return; }
      if(e.keycode === UiohookKey.Tab){ tab = true; return; }
      if(e.altKey || e.ctrlKey || e.metaKey) return;
      for(const [spec, fn] of [[settings.hotkey, capture], [settings.toggleKey, toggleOverlay]]){
        const k = parseKey(spec);
        if(k && e.keycode === UiohookKey[k.key] && (!k.tab || tab)){ fn(); return; }
      }
    });
    uIOhook.on('keyup', e=>{ counters.up(e.keycode); if(e.keycode === UiohookKey.Tab) tab = false; });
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
   所以改用任务计划程序：登录时以最高权限运行 OWPick.exe --hidden，不限运行时长、用电池也照常跑（用 -Force 覆盖同名任务）。
   同时清掉旧版留下的登录项。开发时还是用登录项。
   安装版的 OWPick.exe 在用户装的位置（默认 %LOCALAPPDATA%\Programs\owpick-desktop），自动更新会装回原位置，process.execPath 就是它。
   从便携版换过来的老用户：启动时 settings.autoStart 为真会重新注册一次（见 whenReady 里），任务就自动改指向安装版了。
   PORTABLE_EXECUTABLE_FILE 是以前便携单文件版才有的环境变量（它的 execPath 指向临时解压目录），安装版没有这个变量，留着只是兼容 */
const TASK_NAME = 'OWPick';
const psq = s => "'" + String(s).replace(/'/g, "''") + "'";
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
function applyAutoStart(){
  if(SELFTEST || !app.isPackaged && !process.defaultApp) return;
  if(app.isPackaged && process.platform === 'win32'){
    try{ app.setLoginItemSettings({openAtLogin:false, path: exePath(), args:['--hidden']}); }catch{}
    const exe = exePath();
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
    app.setLoginItemSettings({openAtLogin: !!settings.autoStart, path: exePath(), args});
  }catch(e){ console.error('设置开机启动失败', e); }
}

/* ---------- 游戏启动时自动启动（独立于开机自动启动） ---------- */
const GAME_TASK = 'OWPick Game Watcher';
const gameWatcherPath = () => path.join(process.resourcesPath || '', 'OWPickGameWatcher.exe');
const gameStartAvailable = () => process.platform === 'win32' && app.isPackaged && !SELFTEST;
let gameStartState = '', gameStartApplying = false, gameStartPending = false;
function gameStartScript(enabled, exe, watcher){
  const name = psq(GAME_TASK);
  const actionArg = psq('"' + exe + '"');
  const lines = ['$ErrorActionPreference = "Stop"', '$name = '+name, '$old = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue'];
  if(!enabled) return lines.concat([
    'if ($old) { Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $name -Confirm:$false }'
  ]).join('; ');
  return lines.concat([
    '$watcher = '+psq(watcher), '$argsText = '+actionArg,
    'if (!(Test-Path -LiteralPath $watcher -PathType Leaf)) { throw "Game watcher executable missing" }',
    'if (!$old -or $old.Actions.Count -ne 1 -or $old.Actions[0].Execute -ne $watcher -or $old.Actions[0].Arguments -ne $argsText) { ' +
      'if ($old) { Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue }; ' +
      '$u = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name; ' +
      '$a = New-ScheduledTaskAction -Execute $watcher -Argument $argsText; ' +
      '$t = New-ScheduledTaskTrigger -AtLogOn -User $u; ' +
      '$p = New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Highest; ' +
      '$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew; ' +
      'Register-ScheduledTask -TaskName $name -Action $a -Trigger $t -Principal $p -Settings $s -Force | Out-Null }',
    'if ((Get-ScheduledTask -TaskName $name).State -eq "Disabled") { Enable-ScheduledTask -TaskName $name | Out-Null }',
    'if ((Get-ScheduledTask -TaskName $name).State -ne "Running") { Start-ScheduledTask -TaskName $name }',
    'for ($i=0; $i -lt 20 -and (Get-ScheduledTask -TaskName $name).State -ne "Running"; $i++) { Start-Sleep -Milliseconds 100 }',
    'if ((Get-ScheduledTask -TaskName $name).State -ne "Running") { throw "Game watcher did not start" }'
  ]).join('; ');
}
function applyGameStart(){
  if(!gameStartAvailable()) return;
  gameStartPending = true;
  if(gameStartApplying) return;
  const run = ()=>{
    if(!gameStartPending) return;
    gameStartPending = false; gameStartApplying = true;
    const desired = settings.gameStart === true;
    gameStartState = 'configuring'; notifyMain();
    const finish = err=>{
      gameStartApplying = false;
      if(gameStartPending || (settings.gameStart === true) !== desired){ gameStartPending = true; run(); return; }
      gameStartState = err ? 'error' : desired ? 'enabled' : 'disabled';
      if(err) console.error('配置游戏自启失败', err.message);
      notifyMain();
    };
    try{
      require('child_process').execFile('powershell', ['-NoProfile','-NonInteractive','-Command',gameStartScript(desired, exePath(), gameWatcherPath())],
        {windowsHide:true, timeout:20000}, finish);
    }catch(err){ finish(err); }
  };
  run();
}

/* ---------- 主界面传回来的消息 ---------- */
ipcMain.on('owpick:summary', (_e, msg)=>{
  const s = msg && msg.summary ? msg.summary : msg, shot = !!(msg && msg.shot);
  lastSummary = s; sendStream({kind:'result', summary:s});
  if(adjusting){ sendOverlay({kind:'result', summary:s}); return; }
  // 刚截过图在等结果，或者悬浮窗正开着（主界面里改正了识别结果），就更新悬浮窗
  if((waiting && shot) || (overlay && overlay.isVisible() && !waiting)){
    const slot=pendingCounter;
    waiting=false; pendingCounter=0;
    showOverlay({kind:'result', summary:s});
    if(slot) showCounter(slot);
  }
  tray && trayMenu();
});
ipcMain.on('owpick:toast', (_e, msg)=>{
  if(overlay && overlay.isVisible()) overlay.webContents.send('overlay:toast', String(msg));
  if(streamWindow && streamReady && !streamWindow.isDestroyed()) streamWindow.webContents.send('overlay:toast', String(msg));
});
ipcMain.on('owpick:noboard', ()=>{
  pendingCounter = 0; waiting = false;
  const error = {kind:'error', text:`没找到记分板：按住 Tab 不放，再按 ${hotkeyText.replace('Tab+', '')}`};
  showOverlay(error); sendStream(error);
});
ipcMain.on('overlay:size', (e, h)=>{ if(overlay && e.sender === overlay.webContents) placeOverlay(h); });
ipcMain.on('overlay:adjustDone', (e, save)=>{ if(overlay && e.sender === overlay.webContents) endAdjust(save !== false); });
/** 给主界面的设置（加上现在实际生效的快捷键） */
const publicSettings = () => Object.assign({}, settings, {hotkeyText, toggleText, hookOk, gameStartAvailable:gameStartAvailable(), gameStartState, update, updateState, updateProgress, updateErr, autoUpdate: !!updater, hotkeys: HOTKEYS, adjusting, version: app.getVersion(), packaged: app.isPackaged});
/* ---------- 检查更新 ----------
   启动 5 秒后和之后每小时查一次 GitHub 上最新的 Release（主界面常驻托盘，一开就是好几天，查得勤一点新版才能早点知道）。
   只查不下：查到新版只提示（主界面左上角、设置页、托盘菜单，托盘气泡每个版本弹一次），不会自己下载。
   安装版：用 electron-updater（读 Release 里的 latest.yml）查；用户点「下载并更新」才开始下载安装包，
     显示进度，下好后自动关掉程序、静默装新版、装完自动重新打开。
   下载失败、下载 3 分钟没进度（国内连 GitHub 经常很慢）：回到“有新版本”，可以再点一次，或者打开下载页手动下。
   electron-updater 查不了，或者开发版（没打包）、自测时：用 GitHub API 只查，点了打开下载页；自测时也不自动查（--uishots 会手动调一次截图用）。
   updateState：'' 还没查 / checking 正在查 / latest 已是最新 / available 有新版、点了就能下载并更新 /
     downloading 正在下载（进度在 updateProgress，0~100）/ downloaded 下好了正在重启安装 / new 有新版但只能去下载页 / error 查不了
   updateErr：上次下载没成功（界面提示“可以再试一次或去下载页”） */
const RELEASE_API = 'https://api.github.com/repos/MiraiQWQ/OWPick/releases/latest';
const RELEASE_PAGE = 'https://github.com/MiraiQWQ/OWPick/releases/latest';
const UPDATE_EVERY = 3600e3;   // 每小时查一次新版本（GitHub 不登录每小时能查 60 次，绰绰有余）
let update = null, updateState = '', updateProgress = 0, updateErr = '';   // update = {version, url}
let updater = null;   // electron-updater 的 autoUpdater；开发版、自测时是 null
/* 下载卡住检测：国内连 GitHub 下载常常卡在某个进度不动，electron-updater 自己不会超时，界面会一直显示“正在下载 3%”。
   所以 3 分钟没有任何新进度就取消这次下载，回到“有新版本”，让用户再点一次或者去下载页 */
const STALL_MS = 3 * 60e3;
let lastMove = 0, stallTimer = null;
const verNum = v => String(v || '').replace(/^v/i, '').split('.').map(n=>parseInt(n, 10) || 0);
/** 版本 a 是否比 b 新（按 主.次.修订 比） */
function newerVer(a, b){
  const x = verNum(a), y = verNum(b);
  for(let i=0;i<3;i++){ if((x[i]||0) !== (y[i]||0)) return (x[i]||0) > (y[i]||0); }
  return false;
}
const releaseUrl = v => `https://github.com/MiraiQWQ/OWPick/releases/tag/v${v}`;
/** 安装版才开 electron-updater；只查不下，下载由 downloadAndInstall() 开始，进度走这里的事件 */
function setupUpdater(){
  if(!app.isPackaged || SELFTEST) return;
  try{ updater = require('electron-updater').autoUpdater; }catch(e){ console.error('electron-updater 加载失败，只能用下载页更新', e.message); return; }
  updater.autoDownload = false;         // 查到新版不自己下载，等用户点「下载并更新」
  updater.autoInstallOnAppQuit = true;  // 万一下好了没能马上重启安装，下次退出时也会装上
  updater.on('error', e=>console.error('自动更新出错', e && e.message));   // 必须有人听 error，不然会直接抛出来；失败的处理在 checkUpdate / downloadAndInstall 里
  updater.on('download-progress', p=>{
    lastMove = Date.now();   // 收到数据就算还在动
    const n = Math.floor(p.percent || 0);
    if(n !== updateProgress){ updateProgress = n; notifyMain(); if(tray) trayMenu(); }   // 每涨 1% 才通知一次主界面
  });
}
/** 用 GitHub API 只查不下（开发版、自测、electron-updater 查不了时用） */
async function checkByApi(){
  try{
    // 最多等 15 秒，连不上 GitHub 时别让“正在检查…”一直挂着
    const r = await net.fetch(RELEASE_API, {headers:{'Accept':'application/vnd.github+json', 'User-Agent':'OWPick-desktop'}, signal: AbortSignal.timeout(15000)});
    if(!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const v = String(j.tag_name || '').replace(/^v/i, '');
    update = v && newerVer(v, app.getVersion()) ? {version:v, url: /^https:\/\/github\.com\//.test(j.html_url || '') ? j.html_url : RELEASE_PAGE} : null;
    updateState = update ? 'new' : 'latest';
  }catch(e){ console.error('检查更新失败', e.message); updateState = 'error'; }
}
/** 状态变了：通知主界面、刷新托盘菜单；查到新版时弹一次托盘气泡（每个版本只弹一次，记在 settings.notifiedVer） */
function updateChanged(){
  notifyMain();
  if(!tray) return;
  trayMenu();
  if(!update || !['available', 'new'].includes(updateState)) return;
  if(settings.notifiedVer === update.version || settings.notifiedVer === 'page:' + update.version) return;
  settings.notifiedVer = update.version; saveSettings();
  tray.displayBalloon({iconType:'info', title:`OWPick 有新版本 v${update.version}`,
    content: updateState === 'available'
      ? `你现在用的是 v${app.getVersion()}。点这里下载并更新，下好后会自动重启装好（记录和设置都在）。`
      : `你现在用的是 v${app.getVersion()}。点这里打开下载页，下载 OWPick-Setup 安装包装上就行（记录和设置都在）。`});
}
async function checkUpdate(){
  // 正在下载 / 下好了正在装就不用再查
  if(updateState === 'downloading' || updateState === 'downloaded') return {state: updateState, update};
  updateState = 'checking'; notifyMain();
  let viaApi = !updater;
  if(updater){
    try{
      const r = await updater.checkForUpdates();
      const v = r && r.updateInfo && r.updateInfo.version;
      if(r && r.cancellationToken && v){ update = {version: v, url: releaseUrl(v)}; updateState = 'available'; }   // 有新版（只有新版才带 cancellationToken）
      else if(r){ update = null; updateState = 'latest'; updateErr = ''; }
      else viaApi = true;
    }catch(e){ console.error('自动更新查不了，改用 GitHub API 查', e && e.message); viaApi = true; }
  }
  if(viaApi) await checkByApi();
  updateChanged();
  return {state: updateState, update};
}
/** 点「下载并更新」：下载安装包（显示进度），下好后自动退出并静默安装，装完重新打开。
   下载失败或 3 分钟没进度：回到 available，提示可以再试一次或去下载页 */
async function downloadAndInstall(){
  if(!updater || updateState !== 'available') return;
  const {CancellationToken} = require('electron-updater');
  const token = new CancellationToken();
  let stalled = false;
  updateState = 'downloading'; updateProgress = 0; updateErr = ''; lastMove = Date.now(); updateChanged();
  clearInterval(stallTimer);
  stallTimer = setInterval(()=>{
    if(updateState === 'downloading' && Date.now() - lastMove > STALL_MS){ stalled = true; token.cancel(); }   // 取消后 downloadUpdate 会失败，走下面的 catch
  }, 30e3);
  try{
    await updater.downloadUpdate(token);
    clearInterval(stallTimer);
    updateState = 'downloaded'; updateProgress = 100; updateChanged();
    // Stop the installed watcher before replacing its executable; the next launch
    // reuses the saved game-start setting. Ordinary quitting leaves it running.
    if(gameStartAvailable()){
      try{ await new Promise(resolve=>require('child_process').execFile('schtasks.exe', ['/End','/TN',GAME_TASK], {windowsHide:true,timeout:10000}, ()=>resolve())); }catch{}
    }
    quitting = true;
    setTimeout(()=>updater.quitAndInstall(true, true), 1500);   // 让界面先显示“下好了，正在重启安装”；true, true = 静默安装、装完重新打开
  }catch(e){
    clearInterval(stallTimer);
    console.error(stalled ? '下载新版本卡住了（3 分钟没进度）' : '下载新版本失败', e && e.message);
    updateState = 'available'; updateProgress = 0;
    updateErr = stalled ? '下载卡住了（3 分钟没进度）' : '下载没成功';
    updateChanged();
  }
}
/** 点了更新提示：能自动更新就开始下载并更新；已经在下 / 下好了不用管；只能去下载页就打开下载页 */
function installUpdate(){
  if(updater && updateState === 'available') return void downloadAndInstall();
  if(updateState === 'downloading' || updateState === 'downloaded') return;
  openUpdate();
}
const openUpdate = ()=>shell.openExternal(update ? update.url : RELEASE_PAGE);
ipcMain.handle('desk:checkUpdate', ()=>checkUpdate());
ipcMain.on('desk:installUpdate', ()=>installUpdate());
ipcMain.on('desk:openUpdate', ()=>openUpdate());
function notifyMain(){ if(main) main.webContents.send('desk:settings', publicSettings()); }
ipcMain.handle('desk:getSettings', ()=>publicSettings());
ipcMain.handle('desk:setSettings', (_e, patch)=>{
  patch = patch || {};
  if('pos' in patch && ['left','right','custom'].includes(patch.pos)) settings.pos = patch.pos;
  if('scale' in patch) settings.scale = clamp(patch.scale, 0.7, 1.6, 1);
  if('opacity' in patch) settings.opacity = clamp(patch.opacity, 0.4, 1, 1);
  if('secs' in patch && [0, 10, 20, 40].includes(+patch.secs)) settings.secs = +patch.secs;
  if('detail' in patch && ['brief','full'].includes(patch.detail)) settings.detail = patch.detail;
  if('theme' in patch && ['light','dark'].includes(patch.theme)){ settings.theme = patch.theme; main?.setBackgroundColor?.(settings.theme === 'dark' ? '#0d131d' : '#f2f5f9'); }
  if(typeof patch.captureOverlay === 'boolean') settings.captureOverlay = patch.captureOverlay;
  if('hotkey' in patch && HOTKEYS.includes(patch.hotkey) && patch.hotkey !== settings.toggleKey) settings.hotkey = patch.hotkey;
  if('toggleKey' in patch && (patch.toggleKey === '' || HOTKEYS.includes(patch.toggleKey)) && patch.toggleKey !== settings.hotkey) settings.toggleKey = patch.toggleKey;
  if(['direct','cycle','off'].includes(patch.counterMode) && patch.counterMode!==settings.counterMode){
    settings.counterMode=patch.counterMode;
    pendingCounter=0;
    if(overlay?.isVisible() && lastOverlay?.slot) showLast();
  }
  if(typeof patch.autoStart === 'boolean'){ settings.autoStart = patch.autoStart; applyAutoStart(); }
  if(typeof patch.gameStart === 'boolean') settings.gameStart = patch.gameStart;
  if(patch.resetSpot){ settings.spots = {}; if(settings.pos === 'custom') settings.pos = 'left'; }
  saveSettings(); applyHotkeys(); applyLook();
  if(typeof patch.gameStart === 'boolean') applyGameStart();
  // 悬浮窗开着就马上按新设置重画（位置、大小、精简 / 详细）
  if(overlay && overlay.isVisible()){ placeOverlay(); if(lastOverlay) sendOverlay(lastOverlay); }
  renderStream();
  if(tray){ trayMenu(); tray.setToolTip(`OWPick：游戏里按住 Tab 再按 ${hotkeyText.replace('Tab+', '')}`); }
  notifyMain();
  return publicSettings();
});
ipcMain.on('desk:capture', ()=>capture());
// 只允许主界面在前台、主动点「粘贴」时请求图片；不读文本，不轮询、不上传。
ipcMain.handle('desk:readClipboardImage', e=>{
  if(!main || !main.isFocused() || e.sender!==main.webContents || e.senderFrame?.url!==HOME) return null;
  const image=clipboard.readImage();
  if(image.isEmpty())return null;
  const {width,height}=image.getSize();
  if(width*height>48000000)throw Error('Clipboard image too large');
  return image.toPNG();
});
ipcMain.on('desk:preview', ()=>showLast());
ipcMain.on('desk:adjust', ()=>startAdjust());
ipcMain.on('desk:hide', ()=>hideOverlay());
ipcMain.on('desk:stream', ()=>openStreamWindow());

/* ---------- 托盘 ---------- */
function trayMenu(){
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(!update ? []
      : updateState === 'downloaded' ? [{label:`新版本 v${update.version} 已下载好，正在重启安装…`, enabled:false}, {type:'separator'}]
      : updateState === 'downloading' ? [{label:`正在下载新版本 v${update.version}（${updateProgress}%）`, enabled:false}, {type:'separator'}]
      : updateState === 'available' ? [{label:`有新版本 v${update.version}：下载并更新`, click: installUpdate}, {label:'打开下载页（手动下载）', click: openUpdate}, {type:'separator'}]
      : [{label:`有新版本 v${update.version}：打开下载页`, click: openUpdate}, {type:'separator'}]),
    {label:'打开主界面', click: ()=>showMain()},
    {label:`立即截图识别（游戏里按 ${hotkeyText}）`, click: capture},
    {label:'再看一眼上次的推荐' + (toggleText ? `（${toggleText}）` : ''), enabled: !!lastSummary, click: showLast},
    {label:'隐藏悬浮窗', click: hideOverlay},
    {label:'打开独立直播窗口', click: openStreamWindow},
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
  tray.on('balloon-click', ()=>{ if(update) installUpdate(); });   // 能自动更新就开始下载并更新，不能就打开下载页
  tray.on('right-click', ()=>{ trayMenu(); tray.popUpContextMenu(); });
  trayMenu();
}

app.whenReady().then(()=>{
  if(app.isPackaged && !SELFTEST && !isAdminSync()){
    dialog.showMessageBoxSync({type:'warning', title:'OWPick', buttons:['知道了'], noLink:true,
      message:'请用管理员身份运行 OWPick',
      detail:'游戏以管理员身份运行时，OWPick 没有管理员权限就听不到游戏里的按键，快捷键会没反应。\n\n正常双击 OWPick 会弹出“是否允许”的确认框，点「是」就行。如果还是看到这个提示，请右键 OWPick 图标，选「以管理员身份运行」。'});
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
  // 每次启动都按当前 exe 的位置重新注册一次开机启动：从便携版换成安装版、换了安装位置，任务都会自动改过来
  if(settings.autoStart) applyAutoStart();
  applyGameStart();  // 新用户默认启用游戏启动检测；显式关闭时清理旧任务。
  screen.on('display-metrics-changed', ()=>{ if(overlay && overlay.isVisible()) placeOverlay(); });
  if(SELFTEST) return;   // 自测不自动检查更新（--uishots 会自己调一次）
  setupUpdater();
  setTimeout(checkUpdate, 5000); setInterval(checkUpdate, UPDATE_EVERY);
  if(process.argv.includes('--hidden')) return; // 开机或游戏自动启动：安安静静待在托盘里
  // 手动打开时直接显示主界面（以前只有第一次打开显示，之后缩在托盘里，不直观）
  if(!settings.welcomed){ settings.welcomed = true; saveSettings(); }
  main.once('ready-to-show', ()=>showMain());
});
/* ---------- 自测（开发用）----------
   electron . --selftest=截图.png --out=输出目录
     把一张记分板截图当成 Tab+I 截的图传进去，等识别完把悬浮窗存成 overlay-result.png（详细）和 overlay-brief.png（精简）；
     再真的截一次当前屏幕（没有记分板，应该提示“没找到记分板”），存成 overlay-noboard.png，然后退出
   electron . --uishots=截图.png --out=输出目录
     识别一张截图、检查一次更新后，把主界面每一页存成 app-<页名>.png，再存一张调整位置模式的悬浮窗 overlay-adjust.png
     再加 --fakeupd=downloading / downloaded / new：检查完更新后假装有新版本 v9.9.9 处在这个状态，用来看更新提示长什么样（不会真的下载或安装） */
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
    const fake = arg('fakeupd');
    if(['available', 'downloading', 'downloaded', 'new'].includes(fake)){
      update = {version:'9.9.9', url:RELEASE_PAGE}; updateState = fake; updateProgress = fake === 'downloading' ? 42 : 0;
      notifyMain(); trayMenu();
      console.log('UISHOT fake update', fake);
    }
    await new Promise(r=>setTimeout(r, 2500));
    await main.webContents.insertCSS('#owToast{display:none!important}');   // 截图时不要“识别完成…”那条提示挡住画面（README 截图也用这个）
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
