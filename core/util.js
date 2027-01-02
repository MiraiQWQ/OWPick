/* OWPick 共用核心 · 工具
   网页版（index.html）和桌面版（desktop/app.html）共用 core/ 下的这些普通脚本，全部挂在 window.OW 上。
   不用 ES module、不用打包工具：GitHub Pages、Electron 的 owpick:// 协议、本地双击 index.html 都能直接用。
   加载顺序：util → data → vision → mapocr → history → recommend → session。
   核心逻辑不碰页面元素，有变化时用 OW.emit 发事件，界面自己 OW.on 去刷新：
     toast {msg, more}   要提示一句话（more = 接在正在显示的提示后面）
     data                英雄 / 克制数据换了（重新画全部）
     dataStatus text     在线数据的获取状态
     tpl                 头像模板数量变了
     map                 当前地图变了
     pool                英雄池变了
     lineup              双方阵容变了（识别完、手动改了格子、换了模式……）
     shot {note}         换了一张新截图
     noBoxes             截图里没找到头像位置（网页版弹出手动框选）
     recognizing         开始识别
     recognized info     识别完（info 见 session.recognizedText） */
'use strict';
(function(){
const OW = window.OW = window.OW || {};
const ROLE_CN = {tank:'坦克', damage:'输出', support:'支援'};
const ROLE_ORDER = ['tank','damage','support'];
const store = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch{ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch{ return false; } },
  del(k){ try{ localStorage.removeItem(k); }catch{} },
};
function esc(s){ return String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/* ---------- 简单事件 ---------- */
const subs = {};
function on(name, fn){ (subs[name] = subs[name] || []).push(fn); return fn; }
function off(name, fn){ const a = subs[name]; if(a){ const i = a.indexOf(fn); if(i >= 0) a.splice(i, 1); } }
function emit(name, payload){ for(const fn of (subs[name] || []).slice()){ try{ fn(payload); }catch(e){ console.error('OW 事件 ' + name + ' 处理出错', e); } } }
const toast = msg => emit('toast', {msg, more:false});
/** 提示还在显示就接在后面，不把前一条顶掉 */
const toastMore = msg => emit('toast', {msg, more:true});

/* ---------- 配置（localStorage owpick.cfg，键名和字段都不能改，老用户的数据靠它） ---------- */
// github.io 在国内比 raw.githubusercontent.com 好连；Pages 上的 data.js 本身也每天随仓库更新
const DEFAULT_DATA_URL = 'https://miraiqwq.github.io/OWPick/data.json';
/* 用默认地址时，实际按这一组轮流试（github.io 在国内时好时坏）：先试第一个，
   它 1.5 秒还没回应（或已经失败）就同时再试后面几个 jsDelivr 节点，谁先拿到格式对的数据就用谁。
   用户在设置里自己填了别的地址时，只用那一个 */
const DATA_SOURCES = [
  {name:'GitHub', url:DEFAULT_DATA_URL},
  {name:'jsDelivr', url:'https://cdn.jsdelivr.net/gh/MiraiQWQ/OWPick@main/data.json'},
  {name:'jsDelivr·Fastly', url:'https://fastly.jsdelivr.net/gh/MiraiQWQ/OWPick@main/data.json'},
  {name:'jsDelivr·Gcore', url:'https://gcore.jsdelivr.net/gh/MiraiQWQ/OWPick@main/data.json'},
];
/** 按当前设置要试的地址：空 = 不拉在线数据；等于默认地址 = 上面那一组；别的 = 只用用户填的 */
const dataSources = url => !url ? [] : url.trim().toLowerCase() === DEFAULT_DATA_URL.toLowerCase() ? DATA_SOURCES : [{name:'自定义地址', url}];
const cfg = Object.assign({slots:5, rects:null, role:'all', roleWeighting:true, mapConditions:true, teamAudit:true, dataUrl:DEFAULT_DATA_URL, autoRoster:true, excl:true, fill:true, map:'', mapOn:true, mapAuto:true, pool:[], poolNo:[], poolOnly:false, famOn:true, synOn:true, tierOn:true, styleOn:true, autoClip:true, rankLo:null, rankHi:null, openOn:true, theme:'light'},store.get('owpick.cfg', {}));
if(/raw\.githubusercontent\.com\/MiraiQWQ\/OWPick\//.test(cfg.dataUrl)) cfg.dataUrl = DEFAULT_DATA_URL; // 旧默认值迁移
const saveCfg = () => store.set('owpick.cfg', cfg);
function applyTheme(t){
  const mode = t === 'dark' ? 'dark' : 'light';
  if(typeof document !== 'undefined'){
    if(document.documentElement?.dataset) document.documentElement.dataset.theme = mode;
    const cs = document.querySelector?.('meta[name="color-scheme"]');
    if(cs) cs.content = mode;
    const tc = document.querySelector?.('meta[name="theme-color"]');
    if(tc) tc.content = mode === 'dark' ? '#0d131d' : '#f2f5f9';
  }
  return mode;
}
applyTheme(cfg.theme);
/** 带超时的 fetch，网络差时不会一直卡住 */
function fetchT(url, opts, ms=5000){
  const ac = new AbortController(), t = setTimeout(()=>ac.abort(), ms);
  return fetch(url, Object.assign({signal:ac.signal}, opts)).finally(()=>clearTimeout(t));
}
function loadScript(url){ return new Promise((res, rej)=>{ const s = document.createElement('script'); s.src = url; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
function loadImg(url){ return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; }); }
/** 画布只用来算，不放到页面上 */
function newCanvas(w, h){ const c=document.createElement('canvas'); c.width=w; c.height=h||w; return c; }
const fmt = v => (v>=0 ? '+' : '') + v.toFixed(1);
/** 拿到核心所在的目录（core/ 的上一级），桌面版页面在 desktop/ 里，读 tpl/ 时要用它拼地址 */
const BASE = (()=>{
  const s = document.currentScript && document.currentScript.src;
  return s ? s.replace(/core\/util\.js(\?.*)?$/, '') : '';
})();

OW.util = {ROLE_CN, ROLE_ORDER, store, esc, on, off, emit, toast, toastMore, DEFAULT_DATA_URL, DATA_SOURCES, dataSources, cfg, saveCfg, applyTheme, fetchT, loadScript, loadImg, newCanvas, fmt, BASE};
OW.cfg = cfg;
OW.on = on; OW.off = off; OW.emit = emit;
})();
