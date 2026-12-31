'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const desktopRequire = require('node:module').createRequire(path.resolve(__dirname,'../desktop/main.js'));
const source = fs.readFileSync(path.join(__dirname,'../desktop/main.js'),'utf8');
const display = {id:1, size:{width:1920,height:1080}, scaleFactor:1,
  bounds:{x:0,y:0,width:1920,height:1080}, workArea:{x:0,y:0,width:1920,height:1040}};

function boot(previous = {}, grab = async()=>[{display_id:'1',thumbnail:{isEmpty:()=>false,toPNG:()=>Buffer.from('image')}}]){
  const wins = [], handlers = {}, ipc = new EventEmitter();
  const paths = {appData:'/mock',userData:'/mock/owpick-desktop'};
  let saved;
  class Window extends EventEmitter {
    constructor(opts){
      super(); this.opts=opts; this.visible=!!opts.show; this.destroyed=false;
      this.bounds={x:0,y:0,width:opts.width,height:opts.height}; this.sent=[];
      this.webContents=new EventEmitter();
      this.webContents.send=(...args)=>this.sent.push(args);
      this.webContents.setZoomFactor=v=>{this.zoom=v};
      this.webContents.setWindowOpenHandler=()=>{};
      wins.push(this);
    }
    isFocused(){return false}
    show(){this.visible=true} focus(){} setAlwaysOnTop(){} setIgnoreMouseEvents(){} setOpacity(){} setMovable(){} setFocusable(){}
    setContentProtection(v){this.protected=v}
    loadFile(file,opts){this.file=file;this.query=opts?.query}
    loadURL(){} getBounds(){return this.bounds} setBounds(b){this.bounds=b}
    isVisible(){return this.visible} isDestroyed(){return this.destroyed} isMinimized(){return false}
    showInactive(){this.visible=true} hide(){this.visible=false} close(){this.destroyed=true;this.visible=false;this.emit('closed')}
  }
  ipc.handle=(n,f)=>handlers[n]=f;
  const app={isPackaged:false,requestSingleInstanceLock:()=>true,on:()=>{},getPath:k=>paths[k],setPath:(k,v)=>paths[k]=v,getVersion:()=>'test',whenReady:()=>({then:()=>{}})};
  const electron={app,BrowserWindow:Window,ipcMain:ipc,protocol:{registerSchemesAsPrivileged(){}},
    globalShortcut:{unregisterAll(){},register(){}},screen:{getDisplayNearestPoint:()=>display,getPrimaryDisplay:()=>display,getDisplayMatching:()=>display,getCursorScreenPoint:()=>({x:0,y:0})},
    desktopCapturer:{getSources:async opts=>grab(wins,opts)}};
  const fakeFs={readFileSync:()=>JSON.stringify(previous),mkdirSync(){},writeFileSync:(_p,v)=>saved=JSON.parse(v)};
  const context=vm.createContext({
    console,process:{argv:[],env:{},platform:'linux'}, __dirname:path.join(__dirname,'../desktop'),
    require:k=>k==='electron'?electron:k==='fs'?fakeFs:desktopRequire(k),
    setTimeout:(fn,ms)=>{if(ms===120)queueMicrotask(fn);return 1},clearTimeout:()=>{},
    Buffer,
  });
  const run=vm.runInContext('(function(){'+source+'\ncreateMain(); createOverlay(); return expr=>eval(expr);})()',context);
  return {wins,ipc,handlers,run,saved:()=>saved};
}
test('游戏内直查与轮换始终携带综合推荐，旧版关闭设置继续生效',()=>{
  const b=boot(), overlay=b.wins[1];
  const summary={mode:6,enemies:['a','b'],picks:[{name:'综合首选'}],counters:[null,{enemy:'甲'},null,null,null,{enemy:'乙'}]};
  b.ipc.emit('owpick:summary',{}, {summary});
  function lookup(n){
    b.run('showCounter('+n+')');
    const data=overlay.sent.at(-1)[1];
    assert.equal(data.kind,'result');
    assert.equal(data.summary.picks[0].name,'综合首选');
    return data.slot;
  }
  assert.equal(lookup(6),6);
  assert.equal(lookup(6),6);
  b.handlers['desk:setSettings']({}, {counterMode:'cycle'});
  assert.equal(b.saved().counterMode,'cycle');
  assert.equal(lookup(1),2);
  assert.equal(lookup(3),2);
  assert.equal(lookup(1),6);
  assert.equal(lookup(1),2);
  b.handlers['desk:setSettings']({}, {counterMode:'off'});
  assert.equal(lookup(1),undefined);
  assert.equal(boot({counterKeys:false}).run('settings.counterMode'),'off');
});
test('录屏许可默认关闭，设置能立即切换并保存，旧版设置安全迁移',()=>{
  const b=boot();
  assert.equal(b.wins[1].protected,true);
  b.handlers['desk:setSettings']({}, {captureOverlay:true});
  assert.equal(b.wins[1].protected,false);
  assert.equal(b.saved().captureOverlay,true);
  b.handlers['desk:setSettings']({}, {captureOverlay:'false'});
  assert.equal(b.wins[1].protected,false);
  b.handlers['desk:setSettings']({}, {captureOverlay:false});
  assert.equal(b.wins[1].protected,true);
  assert.equal(boot({captureOverlay:true}).wins[1].protected,false);
});
test('独立窗口使用普通不透明窗口并有稳定名称，跟随推荐，关闭后不会自动重开',()=>{
  const b=boot();
  b.ipc.emit('desk:stream',{});
  const w=b.wins[2];
  assert.equal(w.opts.title,'OWPick 直播画面');
  assert.equal(w.opts.transparent,undefined);
  assert.equal(w.opts.skipTaskbar,undefined);
  assert.equal(w.opts.backgroundColor,'#0d1119');
  assert.equal(w.query.stream,'1');
  assert.equal(w.visible,false);
  w.webContents.emit('did-finish-load');
  assert.equal(w.visible,true);
  assert.equal(w.sent.at(-1)[1].kind,'info');
  const summary={enemies:['ana'],picks:[]};
  b.ipc.emit('owpick:summary',{}, {summary,shot:true});
  assert.equal(w.sent.at(-1)[1].summary,summary);
  b.run('hideOverlay()'); assert.equal(w.visible,true);
  b.ipc.emit('desk:stream',{}); assert.equal(b.wins.length,3);
  w.close(); b.ipc.emit('owpick:summary',{}, {summary,shot:true}); assert.equal(b.wins.length,3);
  b.ipc.emit('desk:stream',{}); assert.equal(b.wins.length,4);
  b.wins[3].webContents.emit('did-finish-load');
  assert.equal(b.wins[3].sent.at(-1)[1].summary,summary);
});
test('本机识别截图不会包含已允许录屏的悬浮窗或同屏独立窗口，截后恢复',async()=>{
  const b=boot({captureOverlay:true},async wins=>{
    assert.equal(wins[1].visible,false);
    assert.equal(wins[2].visible,false);
    return [{display_id:'1',thumbnail:{isEmpty:()=>false,toPNG:()=>Buffer.from('ok')}}];
  });
  b.run('showLast(); openStreamWindow()'); b.wins[2].webContents.emit('did-finish-load');
  assert.equal(b.wins[1].visible,true);
  assert.equal(b.wins[2].visible,true);
  await b.run('capture()');
  assert.equal(b.wins[1].visible,true);
  assert.equal(b.wins[2].visible,true);
  assert.equal(b.wins[2].sent.at(-1)[1].kind,'busy');
  assert.ok(b.wins[0].sent.some(m=>m[0]==='owpick:shot'));
});
test('异屏独立直播窗口保持可见，截图失败也保留窗口及提示',async()=>{
  let observed;
  const b=boot({captureOverlay:true},async wins=>{
    observed=[wins[1].visible,wins[2].visible];
    throw Error('mock error');
  });
  b.run('showLast(); openStreamWindow()');
  b.wins[2].webContents.emit('did-finish-load');
  b.wins[2].bounds={x:2000,y:0,width:340,height:600};
  await b.run('capture()');
  assert.deepEqual(observed,[false,true]);
  assert.equal(b.wins[2].sent.at(-1)[1].kind,'error');
  assert.equal(b.wins[2].visible,true);
  assert.equal(b.wins[1].visible,true);
});
test('独立窗口的 renderer resize 或调整事件不会移动游戏悬浮窗',()=>{
  const b=boot();
  b.run('showLast(); openStreamWindow()');
  const overlay=b.wins[1], win=b.wins[2], old=overlay.getBounds();
  b.ipc.emit('overlay:size',{sender:win.webContents},500);
  assert.equal(overlay.getBounds(),old);
  b.ipc.emit('overlay:size',{sender:overlay.webContents},500);
  assert.equal(overlay.getBounds().height,500);
});

test('同屏独立窗口在截图失败后也恢复，默认保护模式不闪烁',async()=>{
  let observed;
  const b=boot({},async wins=>{
    observed=[wins[1].visible,wins[2].visible];
    throw Error('mock error');
  });
  b.run('showLast(); openStreamWindow()');
  b.wins[2].webContents.emit('did-finish-load');
  await b.run('capture()');
  assert.deepEqual(observed,[true,false]);
  assert.equal(b.wins[2].visible,true);
  assert.equal(b.wins[2].sent.at(-1)[1].kind,'error');
  b.ipc.emit('owpick:noboard',{});
  assert.match(b.wins[2].sent.at(-1)[1].text,/没找到记分板/);
});
test('开机和游戏自启独立、默认分别关闭和开启，旧版设置保留',()=>{
  const b=boot();
  const state=b.handlers['desk:getSettings']();
  assert.equal(state.autoStart,false); assert.equal(state.gameStart,true);
  b.handlers['desk:setSettings']({}, {gameStart:false});
  assert.equal(b.saved().gameStart,false); assert.equal(b.saved().autoStart,false);
  b.handlers['desk:setSettings']({}, {autoStart:true});
  assert.equal(b.saved().autoStart,true); assert.equal(b.saved().gameStart,false);
  assert.equal(boot({autoStart:true}).handlers['desk:getSettings']().gameStart,true);
  assert.equal(boot({autoStart:true}).handlers['desk:getSettings']().autoStart,true);
  assert.equal(boot({gameStart:false}).handlers['desk:getSettings']().gameStart,false);
});
test('游戏启动检测任务仅启动检测器，关闭时停止并注销；支持含空格和引号的路径',()=>{
  const b=boot(),exe="C:\\John's Games\\OWPick.exe",watcher="C:\\John's Games\\resources\\OWPickGameWatcher.exe";
  const enable=b.run('gameStartScript(true,'+JSON.stringify(exe)+','+JSON.stringify(watcher)+')');
  assert.match(enable,/OWPick Game Watcher/);
  assert.match(enable,/New-ScheduledTaskAction -Execute \$watcher -Argument \$argsText/);
  assert.ok(enable.includes("John''s Games"));
  assert.match(enable,/New-ScheduledTaskTrigger -AtLogOn/);
  assert.match(enable,/MultipleInstances IgnoreNew/);
  assert.match(enable,/Start-ScheduledTask/);
  const disable=b.run('gameStartScript(false,'+JSON.stringify(exe)+','+JSON.stringify(watcher)+')');
  assert.match(disable,/Stop-ScheduledTask/);
  assert.match(disable,/Unregister-ScheduledTask/);
  assert.ok(!disable.includes('Start-ScheduledTask'));
});

test('靠近底部：增长时完整显示，缩短时回到保存锚点，不改位置设置',()=>{
  const b=boot({pos:'custom',spots:{1:{x:100,y:1000}}}), w=b.wins[1];
  b.ipc.emit('overlay:size',{sender:w.webContents},300);
  assert.deepEqual(JSON.parse(JSON.stringify(w.bounds)),{x:100,y:740,width:340,height:300});
  b.ipc.emit('overlay:size',{sender:w.webContents},100);
  assert.deepEqual(JSON.parse(JSON.stringify(w.bounds)),{x:100,y:940,width:340,height:100});
  assert.deepEqual(JSON.parse(b.run('JSON.stringify(settings.spots)')),{1:{x:100,y:1000}});
});
test('内容过高时临时等比缩小，恢复后还原用户设置；超宽位置不跑出工作区',()=>{
  const b=boot({scale:1.6,pos:'custom',spots:{1:{x:3000,y:5000}}}), w=b.wins[1];
  b.ipc.emit('overlay:size',{sender:w.webContents},1500);
  assert.ok(w.zoom<1.6);assert.equal(w.bounds.height,1040);
  assert.equal(w.bounds.y,0);assert.ok(w.bounds.x+w.bounds.width<=1920);
  b.ipc.emit('overlay:size',{sender:w.webContents},200);
  assert.equal(w.zoom,1.6);assert.equal(w.bounds.height,320);
  assert.equal(w.bounds.y,720);
  assert.equal(b.run('settings.scale'),1.6);
});
test('拖动过程中内容尺寸更新不会恢复到上次保存的位置',()=>{
  const b=boot({pos:'custom',spots:{1:{x:20,y:40}}}),w=b.wins[1];
  b.run('startAdjust()');
  w.bounds={x:700,y:850,width:340,height:100};
  b.ipc.emit('overlay:size',{sender:w.webContents},300);
  assert.deepEqual(JSON.parse(JSON.stringify(w.bounds)),{x:700,y:740,width:340,height:300});
  b.ipc.emit('overlay:adjustDone',{sender:w.webContents},true);
  assert.deepEqual(b.saved().spots['1'],{x:700,y:740});
});
