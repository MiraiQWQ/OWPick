/* OWPick 共用核心 · 当前这一局
   双方格子（state）、当前截图（src）、自动找到的头像框（autoLoc），
   把“一张图片 → 定位 → 识别 → 记录 → 认地图”串起来。不碰页面元素，结果用事件通知界面（见 core/util.js 开头）。
   localStorage owpick.lineup 记住当前阵容，刷新页面后不用重选 */
'use strict';
(function(){
const OW = window.OW;
const {store, cfg, saveCfg, emit, toast, loadImg, newCanvas} = OW.util;
const D = OW.data, H = D.H, V = OW.vision, Hs = OW.history;

const makeSlots = n => Array.from({length:n}, ()=>({hero:'', score:null, manual:false, thumb:null, thumbUrl:''}));
/* me = 我方第几格是自己（-1 = 不知道）；meManual = 是用户手动标的 */
// clock：截图右上角的比赛时间（秒），读不出为 null；用来判断是不是刚开局（见 recommend.js 开局推荐）
const state = {ally: makeSlots(cfg.slots), enemy: makeSlots(cfg.slots), me:-1, meManual:false, clock:null, boardRoles:[], roleOverride:null};
function resizeSlots(n){
  for(const team of ['ally','enemy']){
    const old = state[team]; state[team] = makeSlots(n);
    old.slice(0,n).forEach((s,i)=>state[team][i]=s);
  }
  if(state.me >= n) state.me = -1;
  state.boardRoles = []; state.roleOverride = null;
}
let src = null;       // 当前截图 canvas
let autoLoc = null;   // 当前截图自动找到的头像框（截图像素坐标），没找到为 null
let shotId = 0, recognizeSeq = 0, sourceRequest = 0;
let pendingShot = null; // 新图尚未完成头像识别：只允许最新任务提交、写历史一次
let manualMapRev = 0;
OW.on('map', change=>{ if(change?.source === 'manual') manualMapRev++; });
const useAutoLoc = () => cfg.autoLoc !== false;
/** auto=true：每队几个人也从截图判断（新截图时）；否则按当前模式找（用户手动切了模式） */
function locate(auto){
  autoLoc = null;
  if(src && useAutoLoc()) try{ autoLoc = V.findSlots(src, auto ? null : cfg.slots, cfg.slots); }catch{}
}
const hasBoxes = () => !!(autoLoc || cfg.rects);
/** 当前截图每个格子的框，缩放到 W×Hh 的画布上：优先用自动找到的，没有就用手动校准的 */
function slotBoxes(team, W, Hh){
  if(autoLoc){
    const sx = W/src.width, sy = Hh/src.height;
    return autoLoc[team].map(b=>[b[0]*sx, b[1]*sy, b[2]*sx, b[3]*sy].map(Math.round));
  }
  return V.boxesFor(team, cfg.rects, cfg.slots, W, Hh);
}
/** 新截图 / 重新框位置后：认出自己那格就用它；认不出时，用户手动标的保留，自动认的清掉 */
function autoMe(){
  const before=state.me;
  const k = src && hasBoxes() ? V.detectMe(slotBoxes('ally', src.width, src.height), src) : -1;
  if(k >= 0){ state.me = k; state.meManual = false; }
  else if(!state.meManual || state.me >= state.ally.length) state.me = -1;
  if(state.me!==before) state.roleOverride=null;
  return k;
}
function recognizeAll(keepManual){
  if(!src || !hasBoxes()) return;
  for(const team of ['ally','enemy']){
    slotBoxes(team, src.width, src.height).forEach((box,i)=>{
      const s = state[team][i], r = V.matchBox(box, src), prev = s.hero;
      s.thumb = r.thumb; s.thumbUrl = r.thumb.toDataURL(); s.dead = r.dead; s.unknown = !!r.unknown;
      if(keepManual && s.manual) return;
      s.manual = false; s.score = r.score; s.kept = false; s.guessed = false;
      s.deadGuess = r.dead && H[r.guess] ? r.guess : '';
      s.sure = V.isSure(r); s.mine = !!r.mine && !!s.sure; // 靠用户自己的标注认出来的
      s.conflict = r.conflict || ''; // 用户标注说是它，内置模型很有把握是另一个（可能以前点错了）
      s.hero = (!r.dead && r.hero && r.score >= V.TH_LO) ? r.hero : '';
      // 阵亡：沿用这个格子上一张截图的英雄，四个角猜的也是它就算有把握；没有上一张就填猜的，请用户确认
      if(r.dead && prev){ s.hero = prev; s.kept = true; s.score = null; s.sure = r.guess === prev; }
      else if(r.dead && s.deadGuess){ s.hero = s.deadGuess; s.guessed = true; s.score = null; }
      if(team==='ally' && i===state.me && s.hero!==prev) state.roleOverride=null;
    });
  }
}
/** 新对局不能沿用旧槽位的人。阵亡角落猜测可以作为待确认候选，猜不出就留空。 */
function discardPreviousHeroes(){
  for(const s of state.ally.concat(state.enemy)){
    if(!s.kept || s.manual) continue;
    s.hero = H[s.deadGuess] ? s.deadGuess : '';
    s.kept = false; s.guessed = !!s.hero; s.sure = false; s.score = null;
  }
}
/** 这个格子是否需要用户确认（识别不确定或没认出来） */
const needsCheck = s => !!s.thumbUrl && !s.manual && !s.unknown && (!s.hero || !s.sure);
const checkCount = () => state.ally.concat(state.enemy).filter(needsCheck).length;

/* ---------- 换人动态：新截图和上一张比，同一格换了英雄就记下来 ---------- */
const swapLog = [];   // [{t, team, i, from, to, me}]
/** 识别完新截图后调用：prev 是识别前的阵容。返回 null（没变化）、{newMatch}（多半是新的一局）或 {list} */
function detectSwaps(prev){
  for(const t of ['ally','enemy']) state[t].forEach(s=>{ s.swapFrom = ''; });
  if(!prev || prev.ally.length !== state.ally.length) return null;
  const ch = [];
  for(const team of ['enemy','ally']) state[team].forEach((s,i)=>{
    const p = prev[team][i];
    // 只认有把握的识别结果，免得认错一次就报“换人”
    if(p && H[p] && s.hero && p !== s.hero && !s.kept && (s.sure || s.manual)) ch.push({team, i, from:p, to:s.hero, me: team==='ally' && i===state.me});
  });
  if(!ch.length) return null;
  if(ch.filter(c=>c.team==='enemy').length >= 3 || ch.length >= 5){ swapLog.length = 0; return {newMatch:true}; }
  const t = Date.now();
  ch.slice().reverse().forEach(c=>{ state[c.team][c.i].swapFrom = c.from; swapLog.unshift({...c, t}); }); // 敌方的排在最上面
  swapLog.splice(8);
  return {list: ch};
}
function swapToast(sw){
  if(!sw) return '';
  if(sw.newMatch) return '看起来是新的一局';
  const txt = team => sw.list.filter(c=>c.team===team).map(c=>`${H[c.from].cn}→${H[c.to].cn}`).join('，');
  return [txt('enemy') && '对面换人：' + txt('enemy'), txt('ally') && '队友换人：' + txt('ally')].filter(Boolean).join('；');
}

/* ---------- 阵容变了：记对局、存阵容、通知界面 ---------- */
/** 改正了“我”那格（或标 / 取消了“我”），这次截图的记录跟着改；再记住当前阵容 */
function commit(){
  Hs.noteMe();
  store.set('owpick.lineup', {ally:state.ally.map(s=>s.hero), enemy:state.enemy.map(s=>s.hero), me:state.me, meManual:state.meManual});
}
function changed(){ commit(); emit('lineup'); }
function restoreLineup(){
  const l = store.get('owpick.lineup', null); if(!l) return;
  for(const team of ['ally','enemy']) (l[team]||[]).slice(0, cfg.slots).forEach((id,i)=>{
    if(id && H[id]) Object.assign(state[team][i], {hero:id, manual:true});
  });
  if(Number.isInteger(l.me) && l.me < cfg.slots){ state.me = l.me; state.meManual = !!l.meManual; }
}

/* ---------- 一张图片进来 ---------- */
function invalidateShot(){
  shotId++; recognizeSeq++; sourceRequest++;
  pendingShot = null;
  OW.mapocr?.cancelMap?.();
}
/** 只换当前截图（测试用，不识别） */
function setSrcCanvas(c){ invalidateShot(); state.roleOverride=null; src = c; }
/** 地图/时间任务绑定当前截图，等英雄识别判断换局后再启动。
   新图未认出地图时，不用上一张截图的自动地图；明确手选的地图只保留在同一局。 */
function mapForShot(shot, id){
  // 地图可能重试多次；比赛时间使用独立 worker，不等地图识别完成。
  OW.mapocr.detectMap(shot).catch(e=>console.warn('地图识别失败',e));
  if(!cfg.openOn || id !== shotId || shot !== src) return;
  (async()=>{
    let sec; try{ sec = await OW.mapocr.readClock(shot); }catch(e){ return; }
    if(sec === undefined || !cfg.openOn || id !== shotId || shot !== src) return;
    state.clock = sec; emit('clock', sec);
  })();
}
function resetMapForShot(newMatch, shot){
  if(!cfg.map) return;
  const manual = cfg.mapSource === 'manual' || (!cfg.mapSource && !cfg.mapAuto);
  // 当前截图识别期间用户亲自选的图属于新图，不被换局判断清掉。
  if(!manual || (newMatch && shot.manualMapRev === manualMapRev)) D.setMap('', 'session');
}
/** 新截图：定位 → 认“我” → 识别 → 确定本局地图。返回 false = 没找到头像位置（发 noBoxes 事件） */
function setSource(img){
  const prev = {ally: state.ally.map(s=>s.hero), enemy: state.enemy.map(s=>s.hero)}; // 用来看谁换了英雄
  invalidateShot();
  src = newCanvas(img.naturalWidth||img.width, img.naturalHeight||img.height);
  src.getContext('2d').drawImage(img,0,0);
  state.ally.concat(state.enemy).forEach(s=>s.manual=false);
  locate(true);
  let note = '', switched = false;
  if(autoLoc && autoLoc.n !== cfg.slots){ // 截图是另一种模式：自动切过去
    switchSlots(autoLoc.n); note = `（看出是 ${autoLoc.n}v${autoLoc.n}，已自动切换）`; switched = true;
  }
  state.clock = null; state.boardRoles = []; state.roleOverride = null;
  pendingShot = {id:shotId, prev, note, manualMapRev};
  emit('shot', {note, switched});
  if(!hasBoxes()){ emit('noBoxes'); return false; }
  autoMe();
  runRecognize(false, note, prev);
  return true;
}
/** 识别要几百毫秒，先让“识别中”显示出来再算。prev = 新截图之前的阵容（只有新截图才传），用来提醒换人。
   只提交最新任务；同一张图重新识别时仍保留首次识别所需的换局与历史信息。 */
async function runRecognize(keepManual, note='', prev=null){
  const job = ++recognizeSeq, shot = src, id = shotId;
  const fresh = pendingShot?.id === id ? pendingShot : null;
  const previous = prev || fresh?.prev;
  const valid = () => job === recognizeSeq && shot === src && id === shotId;
  emit('recognizing');
  toast('识别中…');
  if(V.useBuiltin()) await V.loadBuiltin(); // 第一次识别时内置模板可能还没加载完
  if(!valid()) return null;
  return new Promise(res=>setTimeout(()=>{
    if(!valid()) return res(null);
    recognizeAll(keepManual);
    // 完整 1-2-2 职责图标才作为职责排位证据；已识别队友必须一致。
    const roles = V.boardRoles?.(autoLoc, shot) || [];
    state.boardRoles = roles.length===5 && roles.filter(r=>r==='tank').length===1 && roles.filter(r=>r==='damage').length===2 && roles.filter(r=>r==='support').length===2
      && state.ally.every((s,i)=>!s.hero || !s.sure || H[s.hero]?.role===roles[i]) ? roles : [];
    let sw = previous ? detectSwaps(previous) : null;
    // 5v5/6v6 切换，或者上一局已认出敌方、当前却出现待选英雄问号，也按新局处理。
    const openingTransition = previous && previous.enemy.some(h=>H[h])
      && state.enemy.every(s=>!s.hero) && state.enemy.some(s=>s.unknown);
    if(previous && (previous.ally.length !== state.ally.length || openingTransition || sw?.newMatch)){
      sw = {newMatch:true}; swapLog.length = 0;
      state.ally.concat(state.enemy).forEach(s=>{ s.swapFrom = ''; });
      discardPreviousHeroes();
    }
    if(fresh){
      pendingShot = null;
      resetMapForShot(!!sw?.newMatch, fresh);
    }
    if(previous) Hs.histNewShot(sw && sw.newMatch); // 新截图：记一笔自己用的英雄（commit 里填）
    changed();
    const info = {sw, note:note || fresh?.note || '', need: checkCount(), noTpl: !V.tplCount(), auto: !!autoLoc, useAuto: useAutoLoc(),
      isNew: !!previous, shotId:id};
    info.text = recognizedText(info);
    emit('recognized', info);
    if(fresh && valid()) mapForShot(shot, id);
    res(info);
  }, 30));
}
/** 识别完的那句提示 */
function recognizedText(info){
  if(info.noTpl) return '还没学过头像：点每个格子选一次英雄，网页会记住';
  const how = info.auto ? '' : info.useAuto ? '（没自动找到头像，按校准位置识别；不准就点“校准头像位置”）' : '（按校准位置）';
  const swt = swapToast(info.sw);
  return (swt ? swt + '。' : '') + (info.need ? `识别完成，有 ${info.need} 个需要确认（黄色框）` : '识别完成') + info.note + how;
}
/** 读一张图片文件 / Blob 再 setSource；打不开返回 false */
async function loadBlob(blob){
  const request = ++sourceRequest;
  let url;
  try{
    url = URL.createObjectURL(blob);
    const img = await loadImg(url);
    if(request !== sourceRequest) return undefined;
    setSource(img);
    return true;
  }catch{ if(request !== sourceRequest) return undefined; toast('这张图片打不开'); return false; }
  finally{ if(url) URL.revokeObjectURL(url); }
}
/** 自动读到的图片（桌面版 Tab+I、网页的剪贴板 / 文件夹）：不是记分板的截图（比如普通游戏画面）不要覆盖当前阵容，也不弹校准。
   返回 true = 认了；false = 打不开或没找到记分板 */
async function takeImage(blob, name, quiet=false){
  const request = ++sourceRequest;
  let img, url;
  try{ url = URL.createObjectURL(blob); img = await loadImg(url); }
  catch{ return request === sourceRequest ? false : undefined; }
  finally{ if(url) URL.revokeObjectURL(url); }
  if(request !== sourceRequest) return undefined;
  if(useAutoLoc()){
    const c = newCanvas(img.naturalWidth, img.naturalHeight); c.getContext('2d').drawImage(img, 0, 0);
    let ok = null; try{ ok = V.findSlots(c, null, cfg.slots); }catch{}
    if(!ok){ if(!quiet) toast(`${name}里没找到记分板，跳过了`); return false; }
  }else if(!cfg.rects) return false;
  setSource(img);
  return true;
}

/* ---------- 改阵容 ---------- */
/** 手动选 / 改正一个格子（id = '' 清空）。会把这个头像学成模板（阵亡和“?”头像不学，免得污染模板） */
function setHero(team, idx, id){
  const s = state[team][idx]; if(!s) return;
  if(team==='ally' && idx===state.me && s.hero!==id) state.roleOverride=null;
  s.hero = id; s.manual = !!id; s.score = null; s.swapFrom = ''; s.mine = false; s.conflict = '';
  if(id && s.thumb && !s.dead && !s.unknown && V.learn(id, s.thumb)) V.saveTemplates();
  changed();
}
/** 标 / 取消“这一格是我” */
function toggleMe(i){ state.roleOverride=null; state.me = state.me === i ? -1 : i; state.meManual = true; changed(); }
function swapTeams(){
  [state.ally, state.enemy] = [state.enemy, state.ally]; state.me = -1; swapLog.length = 0;
  state.ally.concat(state.enemy).forEach(s=>{ s.swapFrom = ''; }); state.meManual = false; state.boardRoles=[]; state.roleOverride=null; changed();
}
function clearLineup(){
  invalidateShot();
  Hs.breakGame(); state.ally = makeSlots(cfg.slots); state.enemy = makeSlots(cfg.slots); state.me = -1; swapLog.length = 0; state.meManual = false; state.clock = null; state.boardRoles=[]; state.roleOverride=null; src = null; autoLoc = null;
  if(cfg.map) D.setMap('', 'session');
  emit('shot', {note:'', cleared:true}); changed();
}
/** 把当前每个格子的头像都存为对应英雄的模板，返回新记住几个 */
function learnAll(){
  let n = 0;
  state.ally.concat(state.enemy).forEach(s=>{ if(s.hero && s.thumb && !s.dead && !s.unknown && V.learn(s.hero, s.thumb)) n++; });
  V.saveTemplates();
  return n;
}
/** 切换 5v5 / 6v6：两种模式记分板布局不同，手动校准的头像位置分开保存 */
function switchSlots(n){
  cfg.rectsBy = Object.assign({}, cfg.rectsBy, {[cfg.slots]: cfg.rects});
  cfg.slots = n; cfg.rects = cfg.rectsBy[n] || null; saveCfg();
  resizeSlots(n);
}
/** 用户手动切模式：有截图就按新模式重新识别。返回 false = 没变 */
// 自动识别只属于当前截图，手动筛选可临时纠正，不写入自动职责。
function setRoleFilter(role){
  if(!['all','tank','damage','support'].includes(role)) return;
  // 已标自己的跨职责选择只属于这张截图，不覆盖日常选人偏好。
  if(cfg.slots<6 || !state.ally[state.me]?.hero){ cfg.role=role; saveCfg(); }
  state.roleOverride=role;
}
function setMode(n){
  if(n === cfg.slots) return false;
  switchSlots(n); locate(); emit('shot', {note:'', mode:true});
  if(src && hasBoxes()) runRecognize(true); else { recognizeSeq++; changed(); }
  return true;
}
/** 重新识别当前截图（保留手动改过的格子） */
const rerun = () => runRecognize(true);
/** 手动框好头像位置后保存（rects = {allyFirst, allyLast, enemyFirst, enemyLast}，都是 0~1 的比例） */
function saveRects(rects, n){
  cfg.rects = rects; cfg.slots = n;
  cfg.rectsBy = Object.assign({}, cfg.rectsBy, {[cfg.slots]: rects}); saveCfg();
  resizeSlots(cfg.slots);
  autoLoc = null; // 刚手动框好的，这张截图就按手动的来；下一张截图还是先自动找
  autoMe(); emit('shot', {note:''}); return runRecognize(false);
}
/** 设置里开关“自动找头像位置” */
function setAutoLoc(on){
  cfg.autoLoc = on; saveCfg(); locate(); emit('shot', {note:''});
  if(src && hasBoxes()) runRecognize(true);
}

/* ---------- 启动 ---------- */
/** 数据、模板都准备好：先读本地数据和自己学的模板，恢复上次阵容；在线数据、新英雄名单、内置模板放到后台。
   返回 {oldTpl: 旧版模板个数（第一次时提醒用）} */
async function init({remote=true, roster=true, builtinIdle=true}={}){
  D.initData();
  const templates = await V.initTemplates();
  const oldTpl = templates.filter(t=>!t.v).length;
  let notice = 0;
  if(oldTpl && !cfg.oldTplNoticed){ cfg.oldTplNoticed = true; saveCfg(); notice = oldTpl; } // 只提醒一次
  restoreLineup();
  changed();
  // 在线数据放到后台，网络慢也不影响先用起来
  if(remote && cfg.dataUrl) D.loadRemoteData();
  if(roster) D.checkRoster();
  // 内置模板放到浏览器空闲时再加载，不拖慢打开页面
  if(V.useBuiltin()){
    const go = ()=>V.loadBuiltin().then(()=>emit('lineup'));
    if(builtinIdle) (window.requestIdleCallback || setTimeout)(go, {timeout:3000}); else go();
  }
  return {oldTpl: notice};
}

OW.session = {
  state, makeSlots, resizeSlots, get src(){ return src; }, get autoLoc(){ return autoLoc; },
  useAutoLoc, locate, hasBoxes, slotBoxes, autoMe, recognizeAll, needsCheck, checkCount,
  get shotId(){ return shotId; },
  swapLog, detectSwaps, swapToast, commit, changed, restoreLineup,
  setSrcCanvas, setSource, runRecognize, recognizedText, loadBlob, takeImage,
  setHero, toggleMe, swapTeams, clearLineup, learnAll, switchSlots, setMode, setRoleFilter, rerun, saveRects, setAutoLoc, init,
};
})();
