/* OWPick 共用核心 · 英雄与克制数据、地图、阵容风格、版本强度
   数据来源：data.js（window.OWPICK_DATA）/ 在线 data.json、comps.js（OWPICK_COMPS）、duos.js（OWPICK_DUOS）、guides.js、perks.js。
   H / HEROES / IDX 一直是同一个对象（换数据时原地清空再填），别的模块可以放心先拿到引用 */
'use strict';
(function(){
const OW = window.OW;
const {store, fetchT, cfg, emit, toast} = OW.util;

/* ---------- 英雄与克制数据 ---------- */
let DATA = null;
const HEROES = [], H = {}, IDX = {};
const clearObj = o => { for(const k of Object.keys(o)) delete o[k]; };
let dataLabel = '';
function useData(d, label){
  if(!d || !Array.isArray(d.heroes) || !Array.isArray(d.matrix)) return false;
  DATA = d; HEROES.length = 0; HEROES.push(...d.heroes); clearObj(H); clearObj(IDX);
  d.heroes.forEach((h,i)=>{ IDX[h.id]=i; });
  HEROES.forEach(h=>{ H[h.id]=h; });
  SYN = makeTable(d, 'synergy'); MAT6 = makeTable(d, 'matrix6');
  STATS = d.stats && d.stats['5v5'] ? d.stats : window.OWPICK_DATA?.stats || null;
  dataLabel = label;
  emit('data', {label, text: badgeText()});
  return true;
}
const badgeText = () => DATA && DATA.heroes.length ? `克制数据 ${DATA.updated||'?'} · ${HEROES.length} 名英雄 · ${dataLabel}` : '没有找到 data.js，请先运行 update_data.py';
/* 在线数据是旧版本、没有某一项（搭档 / 6v6 克制表）时，退回本地 data.js 里的（按英雄 id 查，名单顺序不同也没关系） */
function makeTable(d, key){
  if(Array.isArray(d[key])) return {m:d[key], idx:IDX};
  const L = window.OWPICK_DATA;
  if(L && Array.isArray(L[key])){ const idx = {}; L.heroes.forEach((h,i)=>{ idx[h.id] = i; }); return {m:L[key], idx}; }
  return null;
}
function tget(T, a, b){
  if(!T || a===b) return null;
  const i = T.idx[a], j = T.idx[b];
  if(i===undefined || j===undefined) return null;
  const v = T.m[i] && T.m[i][j];
  return v==null ? null : v;
}
const is6 = () => cfg.slots >= 6;
/* 6v6 克制表（两个坦克，和 5v5 不完全一样）；某一对在 6v6 里样本不够时退回 5v5 的分数 */
let MAT6 = null;
const has6 = () => !!MAT6;
/** a 对 b 的克制分数（正 = a 克 b），按当前 5v5 / 6v6 取，没有数据返回 null */
function M(a, b){
  if(is6()){ const v = tget(MAT6, a, b); if(v!=null) return v; }
  const i = IDX[a], j = IDX[b];
  if(i===undefined || j===undefined) return null;
  const v = DATA.matrix[i][j];
  return v==null ? null : v;
}
/* 搭档协同：两个英雄在同一队时，比各自平时多赢的百分点（Counterwatch 搭档统计，已扣掉英雄本身强弱；同队不到 200 场的组合没有） */
let SYN = null;
// 6v6 下坦克 + 坦克不用这份：5v5 一队只有一个坦克，这种组合样本极少、分数不可信（双坦搭配看 duo()）
const bothTank = (a, b) => H[a] && H[b] && H[a].role === 'tank' && H[b].role === 'tank';
const S = (a, b) => is6() && bothTank(a, b) ? null : tget(SYN, a, b);
const hasSyn = () => !!SYN;
/* 英雄强度：Counterwatch 梯队榜，{wr 胜率（已按场次向 50% 收缩）, pr 出场率 %, t 梯队 S~F, n 场次}；6v6 没有就用 5v5 的 */
let STATS = null;
const hasStats = () => !!STATS;
const heroStat = id => (STATS && ((is6() && STATS['6v6'] && STATS['6v6'][id]) || STATS['5v5'][id])) || null;
const statMode = id => STATS && is6() && STATS['6v6'] && STATS['6v6'][id] ? '6v6' : '5v5';

/* ---------- 阵容风格：远程消耗 / 抱团推进 / 突进（comps.js 里的经验分） ---------- */
const COMPS = window.OWPICK_COMPS || {};
const STYLE_CN = ['远程消耗', '抱团推进', '突进'];
const STYLE_SHORT = ['消耗', '推进', '突进'];
// comps.js 没写的新英雄，按子职业给个默认值
const SUB_STYLE = {initiator:[0,1,3], stalwart:[1,3,0], bruiser:[1,3,0], sharpshooter:[3,0,0], flanker:[0,1,3], specialist:[2,2,0],
  recon:[2,0,2], tactician:[2,1,1], medic:[1,2,1], survivor:[1,2,1]};
/** 英雄的风格（三项加起来 = 1），不知道返回 null */
function heroStyle(id){
  const v = COMPS[id] || SUB_STYLE[H[id]?.sub]; if(!v) return null;
  const s = v[0]+v[1]+v[2]; return s ? v.map(x=>x/s) : null;
}
/** 一队的风格：v = 三项平均，main = 主风格（0/1/2；差不多时为 -1 表示混合） */
function teamStyle(ids){
  const vs = ids.map(heroStyle).filter(Boolean); if(!vs.length) return null;
  const v = [0,1,2].map(i=>vs.reduce((s,x)=>s+x[i], 0)/vs.length);
  const o = [0,1,2].sort((a,b)=>v[b]-v[a]);
  return {v, main: v[o[0]] - v[o[1]] >= 0.06 ? o[0] : -1, n: vs.length};
}
// 猜拳：消耗(0) 克 推进(1)，推进(1) 克 突进(2)，突进(2) 克 消耗(0)
const BEATS = [1, 2, 0];
const beatenBy = i => (i+2)%3;
/** 风格 a 对风格 b 的优势，-1 ~ 1 */
function styleEdge(a, b){ let s = 0; for(let i=0;i<3;i++) s += a[i]*(b[BEATS[i]] - b[beatenBy(i)]); return s; }

/* ---------- 6v6 双坦搭配（duos.js 里的经验分） ---------- */
const DUOS = window.OWPICK_DUOS || {type:{}, pairs:[]};
const DUO_PAIR = {};
for(const [a, b, v] of DUOS.pairs || []){ DUO_PAIR[a+'|'+b] = v; DUO_PAIR[b+'|'+a] = v; }
const duoType = id => (DUOS.type || {})[id] || (H[id]?.sub === 'stalwart' ? 'main' : 'off');
const mainStyle = id => { const v = heroStyle(id); if(!v) return -1; const m = Math.max(...v); return v.filter(x=>x===m).length > 1 ? -1 : v.indexOf(m); };
/** 两个坦克同队配不配（推荐分，约 -3 ~ +3）；不是两个坦克返回 null */
function duo(a, b){
  if(a === b || !bothTank(a, b)) return null;
  if(DUO_PAIR[a+'|'+b] != null) return DUO_PAIR[a+'|'+b];
  const ta = duoType(a), tb = duoType(b);
  let v = ta !== tb ? 1 : ta === 'main' ? -1 : -0.5;
  const sa = mainStyle(a), sb = mainStyle(b);
  if(sa >= 0 && sb >= 0) v += sa === sb ? 0.5 : -0.5;
  return v;
}
function addRosterHero(h){
  if(H[h.id]) return false;
  const nh = {id:h.id, en:h.en, cn:h.cn, role:h.role, sub:h.sub, new:true, nodata:true};
  HEROES.push(nh); H[h.id]=nh; return true;
}
let dataStatus = '';
const setStatus = t => { dataStatus = t; emit('dataStatus', t); };
async function loadRemoteData(){
  if(!cfg.dataUrl) return false;
  try{
    const r = await fetchT(cfg.dataUrl, {cache:'no-cache'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const d = await r.json();
    if(!d || !Array.isArray(d.heroes) || !Array.isArray(d.matrix)) throw new Error('格式不对');
    if(DATA && DATA.heroes.length && (d.updated||'') < (DATA.updated||'')){ setStatus('本地数据更新，未替换'); return false; }
    useData(d, '在线');
    store.set('owpick.remoteData', d);
    setStatus('已更新：'+(d.updated||''));
    return true;
  }catch(e){
    setStatus('在线数据获取失败：'+(e.name==='AbortError'?'连接超时':e.message));
    const cached = store.get('owpick.remoteData', null);
    if(cached && (!window.OWPICK_DATA || (cached.updated||'') > (window.OWPICK_DATA.updated||''))) useData(cached, '在线缓存');
    return false;
  }
}
async function checkRoster(){
  if(!cfg.autoRoster) return;
  try{
    const [en, tw] = await Promise.all(['en-us','zh-tw'].map(l=>fetchT('https://overfast-api.tekrop.fr/heroes?locale='+l, {}, 8000).then(r=>{ if(!r.ok) throw 0; return r.json(); })));
    const twName = Object.fromEntries(tw.map(h=>[h.key,h.name]));
    const added = [];
    en.forEach(h=>{ if(addRosterHero({id:h.key, en:h.name, cn:twName[h.key]||h.name, role:h.role, sub:h.subrole})) added.push(twName[h.key]||h.name); });
    if(added.length){ toast('发现新英雄：'+added.join('、')+'（暂无克制数据）'); emit('data', {label:dataLabel, text:badgeText()}); }
  }catch{ /* 离线就算了 */ }
}
/** 启动时：先用本地 data.js，没有就用上次的在线缓存 */
function initData(){
  if(useData(window.OWPICK_DATA, '本地')) return true;
  const cached = store.get('owpick.remoteData', null);
  if(useData(cached, '在线缓存')) return true;
  DATA = {heroes:[], matrix:[], estimated:[]};
  emit('data', {label:'', text:badgeText()});
  return false;
}

/* ---------- 地图权重 ---------- */
const MAP_W = 2.5;   // 地图加成（百分点）× 2.5 = 加进推荐分的分数：大约相当于一组明显的克制关系
const MODE_CN ={control:'占领', escort:'运载目标', hybrid:'攻击 / 护送', push:'机动推进', flashpoint:'闪点作战', clash:'交锋', 'payload-race':'运载竞速', assault:'攻防作战', stadium:'角斗领域（快速 / 竞技里没有）'};
const ARCH_CN = ['远程消耗', '推进', '突进'];
const SUB_CN = {initiator:'先手型', stalwart:'阵地型', bruiser:'重锤型', sharpshooter:'狙击型', flanker:'侧袭型', specialist:'专家型',
  recon:'侦察型', tactician:'战术型', medic:'医疗型', survivor:'生存型'};
const mapList = () => (DATA.maps && DATA.maps.length ? DATA.maps : window.OWPICK_DATA?.maps) || [];
const curMap = () => mapList().find(m=>m.id===cfg.map) || null;
/** 当前是否启用地图加成（选了图、开关打开、5v5；6v6 没有地图数据） */
const mapActive = () => !!curMap() && cfg.mapOn && cfg.slots < 6;
/** 英雄在当前地图的加成（百分点，已按场次打折） */
const mapBonus = id => { const m = curMap(); return m && m.b[id] || 0; };
/** 换地图（'' = 不选），界面收到 map 事件后刷新 */
function setMap(id){ cfg.map = id; OW.util.saveCfg(); emit('map'); }
/** 地图那一栏下面的说明文字（可能含 HTML 转义过的英文名） */
function mapHint(){
  const m = curMap(), esc = OW.util.esc;
  if(!mapList().length) return '没有地图数据，请重新运行 update_data.py';
  if(m && cfg.slots >= 6) return '6v6 暂时没有地图数据，地图胜率不参与推荐';
  if(!m) return '';
  // 打法倾向：和 50% 差得明显的才提示
  const tips = (m.arch||[]).map((v,i)=>v==null ? '' : v >= 50.6 ? ARCH_CN[i]+'偏强' : v <= 49.4 ? ARCH_CN[i]+'偏弱' : '').filter(Boolean);
  return `${m.stadium?'角斗领域 · ':''}${MODE_CN[m.mode]||''}${m.cn!==m.en?' · '+esc(m.en):''} · ` + (tips.length ? `这张图${tips.join('、')}（阵容胜率统计）` : '各种阵容在这张图上胜率差不多');
}

/* ---------- 英雄资料：上手要点 / 技能 / 补丁 / 威能 ---------- */
const GUIDES = window.OWPICK_GUIDES || {};
const RECENT_DAYS = 21;
// 在线数据可能是旧版本、没有技能和补丁字段，这时退回本地 data.js 里的
const heroInfo = id => (DATA.info && DATA.info[id]) || window.OWPICK_DATA?.info?.[id] || null;
const heroPatches = id => (DATA.patches || window.OWPICK_DATA?.patches || {})[id] || [];
const patchMode = () => cfg.slots >= 6 ? '6v6' : '5v5';
/** 当前模式（5v5 / 6v6）下的改动，错误修正两种模式都算 */
const modePatches = id => heroPatches(id).filter(p=>p.m===patchMode() || p.m==='all');
const daysAgo = d => (Date.now() - new Date(d+'T00:00:00').getTime()) / 864e5;
/** 改动方向汇总：>0 偏加强，<0 偏削弱 */
const patchDir = p => p.g.reduce((s,g)=>s + g[1].reduce((t,l)=>t+(l[1]||0), 0), 0);
// 威能列表 [级别, 英文名, 中文名, 说明, 图标]；在线数据是旧版本时退回本地 data.js
const heroPerks = id => (DATA.info && DATA.info[id] && DATA.info[id].pk) || window.OWPICK_DATA?.info?.[id]?.pk || null;
/** 页面底部那段数据来源说明 */
function footText(){
  return `克制分数来自 ${DATA.source||'本地数据'}：正数表示前者克后者，按真实对局里的单挑和团战结果统计，仅供参考。`
    + (has6() ? ' 5v5 和 6v6 各用各自的克制表（6v6 样本不够的组合用 5v5 的）。' : ' 6v6 暂时用的是 5v5 的克制表。')
    + (STATS ? ' 版本强度来自 Counterwatch 梯队榜。阵容风格是经验分。' : '') + (DATA.estimated&&DATA.estimated.length ? ` ${DATA.estimated.map(id=>H[id]?.cn).join('、')} 的样本还不够，用的是按技能估算的值。` : '');
}

OW.data = {
  get DATA(){ return DATA; }, HEROES, H, IDX, useData, initData, badgeText, get status(){ return dataStatus; },
  makeTable, tget, is6, has6, M, S, hasSyn, hasStats, heroStat, statMode,
  COMPS, STYLE_CN, STYLE_SHORT, SUB_STYLE, heroStyle, teamStyle, BEATS, beatenBy, styleEdge, DUOS, duoType, duo,
  addRosterHero, loadRemoteData, checkRoster,
  MAP_W, MODE_CN, ARCH_CN, SUB_CN, mapList, curMap, mapActive, mapBonus, setMap, mapHint,
  GUIDES, RECENT_DAYS, heroInfo, heroPatches, patchMode, modePatches, daysAgo, patchDir, heroPerks, footText,
};
})();
