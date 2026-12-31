/* OWPick 共用核心 · 英雄与克制数据、地图、阵容风格、版本强度
   数据来源：data.js（window.OWPICK_DATA）/ 在线 data.json、comps.js（OWPICK_COMPS）、duos.js（OWPICK_DUOS）、guides.js、perks.js。
   H / HEROES / IDX 一直是同一个对象（换数据时原地清空再填），别的模块可以放心先拿到引用 */
'use strict';
(function(){
const OW = window.OW;
const {store, fetchT, cfg, emit, toast, dataSources} = OW.util;

/* ---------- 英雄与克制数据 ---------- */
let DATA = null, LOCAL = null, nexon = null;
const HEROES = [], H = {}, IDX = {};
const clearObj = o => { for(const k of Object.keys(o)) delete o[k]; };
let dataLabel = '';
function useData(d, label){
  // 先完整验证，再改动共享数据/索引，失败时必须保留正在运行的数据。
  if(!okData(d)) return false;
  LOCAL = d===window.OWPICK_DATA ? d : okData(window.OWPICK_DATA) ? window.OWPICK_DATA : null;
  // 旧版在线包不能覆盖更新的本地韩服数据。
  nexon = [d.nexon, LOCAL?.nexon].filter(validNexon)
    .sort((a,b)=>b.date.localeCompare(a.date))[0] || null;
  clearMatchupCaches();
  DATA = d; HEROES.length = 0; HEROES.push(...d.heroes); clearObj(H); clearObj(IDX);
  d.heroes.forEach((h,i)=>{ IDX[h.id]=i; });
  HEROES.forEach(h=>{ H[h.id]=h; });
  SYN = makeTable(d, 'synergy'); MAT6 = Array.isArray(d.matrix6) ? {m:d.matrix6, idx:IDX} : null;
  META5 = metaTable(d, '5v5');
  META6 = metaTable(d, '6v6');
  STATS = d.stats && d.stats['5v5'] ? d.stats : LOCAL?.stats || null;
  RANKST = d.rankStats && d.rankStats.h ? d.rankStats : LOCAL?.rankStats || null; rankCache = null;
  dataLabel = label;
  emit('data', {label, text: badgeText()});
  return true;
}
/* ---------- 数据有多旧 ----------
   data.json 由 GitHub Actions 定时生成：定的是每天 UTC 20:17（北京时间次日 04:17），但 GitHub 的定时任务常常晚跑很久，
   实际多在第二天 UTC 08:00 ~ 15:00（北京时间当天下午到晚上）才跑，updated 写的是实际跑的那天的 UTC 日期。
   新数据带 updatedAt（完整时间，按它算最准）；旧数据没有，就按 updated 那天 UTC 中午估。
   “几天前”按本机日期数，北京时间看 updated 那天生成的就是“今天” */
const RUN_UTC = 'T12:00:00Z';
// 精确批次时间必须含时区；旧版只写日期的仍用每日中午估显示日期。
const exactTime = v => typeof v==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(v)
  ? Date.parse(v) : NaN;
const CRON_H = 20, CRON_M = 17;   // 定时任务的时间（UTC），新一批数据最早也要等到这个点之后才可能出来
const OLD_DAYS = 3;        // 超过这么多天算旧数据：标签变黄、悬浮窗提醒
/** 数据是什么时候生成的（毫秒时间戳），没有日期返回 NaN */
function dataTime(d){
  if(!d) return NaN;
  const t = exactTime(d.updatedAt);
  if(Number.isFinite(t)) return t;
  return /^\d{4}-\d\d-\d\d$/.test(d.updated || '') ? Date.parse(d.updated + RUN_UTC) : NaN;
}
const pad2 = n => String(n).padStart(2, '0');
/** 生成日期（按本机时区），full = 带年份 */
function dataDay(d, full){
  const t = dataTime(d); if(isNaN(t)) return (d && d.updated) || '?';
  const x = new Date(t), md = pad2(x.getMonth()+1) + '-' + pad2(x.getDate());
  return full ? x.getFullYear() + '-' + md : md;
}
/** 数据是几天前生成的（按本机日期数，今天生成的算 0），没有日期返回 null */
function dataAge(d=DATA, now=Date.now()){
  const t = dataTime(d); if(isNaN(t)) return null;
  const day = v => { const x = new Date(v); return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()); };
  return Math.max(0, Math.round((day(now) - day(t)) / 864e5));
}
const ageText = a => a === 0 ? '今天' : a === 1 ? '昨天' : a + ' 天前';
let lastFail = false;      // 最近一次在线获取是不是失败了
/** 数据标签：{text, old: 超过 3 天（标黄）, tip: 鼠标悬停的说明} */
function badge(){
  if(!(DATA && DATA.heroes.length)) return {text:'没有找到 data.js，请先运行 update_data.py', old:false, tip:''};
  const a = dataAge(), dataOld = a != null && a > OLD_DAYS;
  const labels={counter5v5:'5v5 克制',counter6v6:'6v6 克制',stats5v5:'5v5 强度',stats6v6:'6v6 强度',
    rankStats:'段位强度',rankMapStats:'分段位地图',maps:'地图',synergy:'搭配',patches:'补丁'};
  const warnings=[], details=[];
  if(DATA.datasetStatus) for(const [key,label] of Object.entries(labels)){
    const info=datasetInfo(key);
    const date=info.updatedAt && !isNaN(Date.parse(info.updatedAt)) ? dataDay({updatedAt:info.updatedAt},true) : '日期未知';
    const status=info.status==='refreshed'?'本批已更新':info.status==='retained'?'沿用旧数据':info.status==='unavailable'?'暂无数据':'状态未知';
    details.push(label+'：'+status+'（'+date+'）');
    if(info.status==='retained'||info.status==='unavailable') warnings.push(label);
  }
  if(nexon){
    const nAge=dataAge({updated:nexon.date});
    details.push('韩服对阵胜率：'+nexon.date+(nAge!=null?'（'+ageText(nAge)+'）':''));
    if(nAge!=null && nAge>OLD_DAYS) warnings.push('韩服对阵');
  }
  const old=dataOld||warnings.length>0;
  let text = `英雄数据 ${dataDay(DATA)}${a != null ? '（'+ageText(a)+'）' : ''} · ${HEROES.length} 名英雄 · ${dataLabel}`;
  if(dataOld && lastFail) text += ' · 在线数据获取失败，正在用旧数据';
  if(warnings.length) text += ' · '+warnings.join('、')+' 未更新';
  const tip=[dataOld ? `英雄数据已经 ${a} 天没更新了，推荐可能和现在的版本有出入` : '',
    ...details, ...(!DATA.datasetStatus?['旧版数据未记录分项更新时间，不能确认每项是否本批刷新']:[])].filter(Boolean).join('\n');
  return {text, old, tip};
}
const badgeText = () => badge().text;
/** 旧版整包日期不等于分项日期。没有来源状态就明确返回未知。 */
const datasetInfo = (key,d=DATA) => d?.datasetStatus?.[key] || {status:'unknown',updatedAt:null};

/* 在线数据是旧版本、没有某一项（搭档）时，退回本地 data.js 里的（按英雄 id 查，名单顺序不同也没关系） */
function makeTable(d, key){
  if(Array.isArray(d[key])) return {m:d[key], idx:IDX};
  const L = LOCAL;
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
// 旧指数只保留给历史证据检查，不能跨模式补缺或参与推荐。
let MAT6 = null;
const has6 = () => !!META6?.observed;
function legacyIndex(a, b){
  if(is6()) return has6() ? tget(MAT6,a,b) : null;
  const i = IDX[a], j = IDX[b];
  if(i===undefined || j===undefined) return null;
  const v = DATA.matrix[i][j];
  return v==null ? null : v;
}
/* Counterwatch 的原始指数不是胜率。说明、证据和推荐分分开存取。
   [duel, team, n]：a 占与 b 互相击杀比例%、双方同场时 b 一方死亡比例%、贡献玩家数。
   这两项是原始指标，不是中心化指数；用对拼方向检查一致性，不反推或伪造指数。
   新元数据缺失时，现有数据仍可读；天使、生命之梭通常主要靠保护而非直接击杀，
   它们统计指数占优时保守降权，不能被展示成已确认的直接克制。 */
let META5 = null, META6 = null;
const LOW_DIRECT = new Set(['mercy', 'lifeweaver']);
function metaTable(d, mode){
  const m = d && d.counterMeta && d.counterMeta[mode];
  if(!Array.isArray(m)) return null;
  return {m, idx:IDX, observed: d.counterMetaSource?.[mode]==='observed'};
}
const pct = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 100 ? x : null;
// 同模式、同对手的同职业参照。删除本对位，避免用自己验证自己。
const peerCache = new Map();
function peerMedian(table,mode,a,b){
  if(!table || !H[a] || !H[b]) return null;
  const key = mode+'|'+a+'|'+b;
  if(peerCache.has(key)) return peerCache.get(key);
  const values=[];
  for(const h of HEROES){
    if(h.id===a || h.id===b || h.role!==H[a].role) continue;
    const row=tget(table,h.id,b);
    if(pct(row?.[0])!=null && Number.isFinite(row[2]) && row[2]>=200) values.push(row[0]);
  }
  values.sort((x,y)=>x-y);
  const mid=values.length>>1;
  const value=values.length<5 ? null : values.length%2 ? values[mid] : (values[mid-1]+values[mid])/2;
  peerCache.set(key,value);
  return value;
}
// 原始读数只取当前模式、当前方向的实测页。
const observedTable = () => is6() ? META6 : META5;
function observedStat(table,a,b,col){
  if(!table?.observed) return null;
  const row=tget(table,a,b);
  return pct(row?.[col])!=null && Number.isFinite(row[2]) && row[2]>0
    ? {share:row[col],players:row[2]} : null;
}
const duelStats = (a,b) => observedStat(observedTable(),a,b,0);
const teamStats = (a,b) => observedStat(observedTable(),a,b,1);
// 同一对手、同一模式，按英雄等权平均，排除自己和镜像。
const duelCache = new Map();
function relativeDuel(a,b){
  const mode6=is6();
  const key=(mode6?'6|':'5|')+a+'|'+b;
  if(duelCache.has(key)) return duelCache.get(key);
  const stat=duelStats(a,b);
  if(!stat){ duelCache.set(key,null); return null; }
  let sum=0,count=0;
  for(const h of HEROES){
    if(h.id===a || h.id===b || h.role!==H[a].role) continue;
    const peer=duelStats(h.id,b);
    if(peer){sum+=peer.share;count++;}
  }
  const average=count ? sum/count : null;
  const res={...stat,average,delta:count ? stat.share-average : null};
  duelCache.set(key,res);
  return res;
}
const CENTER_ROLES = ['tank', 'damage', 'support'];
const MIN_BASE = 4;
const WR_WEIGHT = 0.15, DUEL_WEIGHT = 0.70, TEAM_WEIGHT = 0.40, WR_PRIOR = 100;
const DUEL_WEIGHT_6V6 = 0.75, TEAM_WEIGHT_6V6 = 0.50;
// 纯辅助挂件型英雄（天使平时互杀均值仅 ~9%）的对位击杀在 logit 尾端极易把偶发开大反杀放大为虚假克制，统一按对称小权重缩放。
const NON_DUEL = new Set(['mercy']);
const NON_DUEL_SCALE = 0.1;
const clampP = p => Math.max(0.01, Math.min(0.99, p));
const logit = p => { const c = clampP(p); return Math.log(c / (1 - c)); };
const fromLogit = z => (1 / (1 + Math.exp(-z)) - 0.5) * 100;
/** 职责分组双向去基线（Bradley-Terry 对数几率残差）：
    在 logit 空间扣除「A 对 B 职责的平时均值」与「A 职责对 B 的平时均值」，只保留两两净相克。
    样本不足（如极小测试夹具或刚上线缺对手的新英雄）时退回原始差值，始终保证正反对称。 */
function buildRoleCenter(getProb){
  const byRole = Object.fromEntries(CENTER_ROLES.map(r => [r, HEROES.filter(h => h.role === r).map(h => h.id)]));
  const raw = new Map();
  const getZ = (a, b) => {
    const k = a + '|' + b;
    if(raw.has(k)) return raw.get(k);
    const p = getProb(a, b);
    const z = p == null ? null : logit(p);
    raw.set(k, z);
    return z;
  };
  const mHR = {}, mRR = {};
  for(const h of HEROES){
    mHR[h.id] = {};
    for(const r of CENTER_ROLES){
      let s = 0, c = 0;
      for(const o of byRole[r]){
        if(o === h.id) continue;
        const z = getZ(h.id, o);
        if(z != null){ s += z; c++; }
      }
      mHR[h.id][r] = {avg: c ? s / c : null, count: c};
    }
  }
  for(const r1 of CENTER_ROLES){
    mRR[r1] = {};
    for(const r2 of CENTER_ROLES){
      let s = 0, c = 0;
      for(const a of byRole[r1]) for(const b of byRole[r2]){
        if(a === b) continue;
        const z = getZ(a, b);
        if(z != null){ s += z; c++; }
      }
      mRR[r1][r2] = c ? s / c : null;
    }
  }
  // 固定每一对的计算方向，反向只取负号，避免浮点舍入造成微小不对称。
  return function centered(a, b){
    if(a === b || !H[a] || !H[b]) return null;
    if(a>b){
      const v=centered(b,a);
      return v==null ? null : -v;
    }
    const p = getProb(a, b);
    if(p == null) return null;
    const rA = H[a].role, rB = H[b].role;
    const mA = mHR[a]?.[rB], mB = mHR[b]?.[rA], rr = mRR[rA]?.[rB];
    if(mA && mB && mA.count >= MIN_BASE && mB.count >= MIN_BASE && rr != null){
      return fromLogit(getZ(a, b) - (mA.avg - mB.avg - rr));
    }
    return (p - 0.5) * 100;
  };
}
// 两种观测各自按模式建立基线，不能拿击杀基线解释同场死亡。
const centerCache = new Map();
function clearMatchupCaches(){
  peerCache.clear(); duelCache.clear(); centerCache.clear(); wrCenterCache.clear();
}
function observedEdge(a,b,col){
  const table=observedTable();
  if(!table?.observed || a===b || !H[a] || !H[b]) return null;
  const read=(x,y)=>observedStat(table,x,y,col);
  const ab=read(a,b), ba=read(b,a);
  if(!ab || !ba) return null;
  const key=patchMode()+'|'+col;
  if(!centerCache.has(key)){
    centerCache.set(key,buildRoleCenter((x,y)=>{
      const xy=read(x,y), yx=read(y,x);
      if(!xy || !yx || xy.share+yx.share===0) return null;
      return xy.share/(xy.share+yx.share);
    }));
  }
  const v=centerCache.get(key)(a,b);
  if(v==null) return null;
  const n=Math.min(ab.players,ba.players);
  const scale=col===0 && (NON_DUEL.has(a)||NON_DUEL.has(b)) ? NON_DUEL_SCALE : 1;
  return v*Math.min(1,n/200)*scale;
}
const duelEdge = (a,b) => observedEdge(a,b,0);
const teamEdge = (a,b) => observedEdge(a,b,1);
function counterEvidence(a, b){
  const raw = legacyIndex(a,b); if(raw == null) return null;
  const mode6 = is6();
  const mode=mode6?'6v6':'5v5', table=mode6?META6:META5;
  const m=tget(table,a,b), reverse=tget(table,b,a);
  // 展示本方向的实际观测；计算将两个方向转换到同一坐标，保证正反推荐分对称。
  // 旧格式双向数值系人为镜像，不能用于双向样本确认。
  const duel=pct(m?.[0]), team=pct(m?.[1]), rd=pct(reverse?.[0]);
  const players = row => typeof row?.[2]==='number' && Number.isFinite(row[2]) && row[2]>=0 ? row[2] : null;
  const n=players(m), rn=players(reverse);
  const observed=!!table?.observed;
  const sample=observed && n!=null && rn!=null && duel!=null && rd!=null ? Math.min(n,rn) : null;
  const availableSamples=[n,rn].filter(x=>x!=null);
  const conservativeN=availableSamples.length ? Math.min(...availableSamples) : null;
  const calcDuel=duel==null ? (rd==null ? null : 100-rd) : rd==null ? duel : (duel+100-rd)/2;
  const mismatch=duel!=null && rd!=null && Math.abs(duel+rd-100)>1.01;
  // 两页的原始方向指数也必须相符；若上游批次混杂等导致冲突，保留原值供排查，暂停加分。
  const rawConflict=observed && Number.isFinite(m?.[3]) && Number.isFinite(reverse?.[3])
      && Math.abs(m[3]+reverse[3])>.21;
  const winner=raw>0?a:b;
  const winningDuel=calcDuel==null?null:raw>0?calcDuel:100-calcDuel;
  let kind='stat', weight=1;
  if(raw!==0){
    if(winningDuel!=null){
      if(winningDuel<45){kind='mixed';weight=.35;}
      else if(winningDuel<55){kind='unclear';weight=.65;}
      else kind='duel';
    }else if(LOW_DIRECT.has(winner)){kind='mixed';weight=.35;}
  }
  if(conservativeN!=null) weight*=Math.min(1,conservativeN/200);
  // 阵容粗估继续使用统计分，但矛盾或缺失双向证据也应保守处理。
  const invalid=mismatch||rawConflict||conservativeN===0;
  const teamScore=invalid?0:raw*weight*(calcDuel!=null && sample==null?.5:1);
  const peer=calcDuel==null?null:peerMedian(table,mode,a,b);
  const opposite=calcDuel==null?null:peerMedian(table,mode,b,a);
  if(raw && peer!=null && opposite!=null){
    const sign=Math.sign(raw);
    const left=sign*(calcDuel-peer), right=sign*(calcDuel+opposite-100);
    const extreme=peer>=85||peer<=15||opposite>=85||opposite<=15;
    if(Math.min(left,right)>=3 && sample!=null && sample>=200) kind='duel';
    else if(extreme||Math.max(left,right)<=-3||winningDuel<45) kind='mixed';
    else kind='unclear';
    weight=kind==='duel'?1:kind==='mixed'?0:.5;
    weight*=sample==null ?.5*Math.min(1,(conservativeN??200)/200):Math.min(1,sample/200);
  }else if(kind==='mixed') weight=0;
  else if(kind==='duel' && (sample==null || sample<200)){
    kind='unclear';
    weight=sample==null ?.5*Math.min(1,(conservativeN??200)/200):sample/200;
  }
  if(invalid){kind='unclear';weight=0;}
  const score=weight?raw*weight:0;
  return {raw,score,teamScore,kind,duel,team,n,mode,weight,peer,opposite,sample,
          observed,reversePlayers:observed?rn:null,paired:sample!=null,mismatch,rawConflict};
}
const recM = (a,b) => counterEvidence(a,b)?.score ?? null;
/* 独立的、经联网与人工逐条核实的技能机制规则；结合 2026 赛季技能改动与实战共识复核（2026-12-31）。
   [优势方, 劣势方, 复核经验分, 类型, 原因, 轻度纠偏分, 可选项{mutual, tag, adj6}]。
   adj 为综合分里的对称轻度纠偏（对 [a,b] 加 adj，对 [b,a] 减 adj）；mutual 表示双方互克/双向风险/版本提醒（direction=0）。 */
const MECHANIC_REVIEW = '2026-12-31';
const MECHANIC_REVIEW_6V6 = '2026-12-31';
const MECHANIC_CAP = 3;
const MECHANIC_ROWS = [
  // 第 1 批：反常识统计修正与经典防空/反突进
  ['widowmaker','mercy',1.0,'位置依赖','远处可压制开阔飞行路线和复活点；天使贴掩体时需换角度，也防她开女武神飞脸偷袭。',3.0],
  ['ashe','mercy',1.2,'位置依赖','开镜可压制天使飞行落点，炸药可连带消耗；隔墙治疗时优势很小，留意女武神飞脸。',2.2],
  ['cassidy','mercy',0.8,'位置依赖','中距离直射可盯住天使飞行落点，远距离伤害衰减会削弱压制。',1.2],
  ['soldier-76','mercy',0.8,'位置依赖','持续跟枪可压低飞行中的天使血量；她贴掩体短飞时别追出队友视野。',1.2],
  ['zarya','dva',1.2,'技能交互','粒子炮主武器光束不受防御矩阵阻挡，正面有效射程内压制 D.Va；但查莉娅短腿无纵向位移，D.Va 高机动可在高台图绕开切后排。',2.2],
  ['symmetra','dva',0,'互克提示','双方互克：秩序之光近距离主光束穿矩阵、哨戒炮减速能融化机甲；但手短身板脆，落单易被 D.Va 飞脸一套秒。',1.5,{mutual:true}],
  ['pharah','reaper',1.2,'位置依赖','高空与射程绝对压制死神（尤其配天使双飞），死神虽有中距离点射技能仍难摸到空中目标。',4.5],
  ['jetpack-cat','pharah',0.9,'辅助防空','常驻高机动自由高速飞行极其克制法老之鹰的慢速火箭；属辅助位特殊规则，正面打爆双飞仍需配合输出位。',-2.0,{tag:'辅助防空'}],
  ['juno','pharah',0.5,'辅助限制','高机动加直射与追踪飞雷不易被法鸡炸死、可限制骚扰；属辅助位特殊规则，不能替代主力防空输出。',-10.0,{tag:'辅助限制'}],
  ['doctrine','pharah',0.5,'辅助限制','直射武器加注能飞行可限制骚扰法鸡、不易被火箭直击；属辅助位特殊规则，主防空仍需输出位或 D.Va。',-6.5,{tag:'辅助限制'}],
  ['brigitte','tracer',0.9,'功能克制','连枷、飞锤击退、盾击和护甲包可有效保后排并打断猎空切入，属团队反突进而非单杀优势。',2.5,{adj6:1.0}],
  ['brigitte','wrecking-ball',0.9,'功能克制','飞锤击退与盾击可打断破坏球滚动和砸地节奏、护甲包保后排，属团队反突进而非单杀优势。',3.5],
  ['brigitte','doomfist',0.8,'功能克制','飞锤位移与盾击可干扰末日铁拳蓄拳和进场节奏、保护后排；需防铁拳绕视角强冲。',3.2],
  ['winston','zenyatta',0,'风险提示','双向风险：温斯顿切落单禅雅塔占优；但若副辅保住禅雅塔，挂乱会极快融化跳进来的坦克。',2.0,{mutual:true}],
  ['tracer','zenyatta',0,'风险提示','双向风险：猎空切孤立无位移的禅雅塔占优；但若禅雅塔有队友保或提前挂乱反打，猎空同样易被秒。',1.5,{mutual:true}],
  // 第 2 批：功能型克制、2026 路霸重做与经典对位复核
  ['ana','mauga',0.8,'功能克制','禁疗手雷直接废掉心脏过载的吸血续航，睡眠镖也易命中大身板；注意视线、冷却和敌方雾子铃净化。',3.5,{adj6:2.2}],
  ['ana','junker-queen',0.8,'功能克制','禁疗可阻断创伤流血与大招带来的持续自疗；仍受掩体、冷却和敌方净化影响。',2.5],
  ['kiriko','ana',0.8,'功能克制','铃可为队友群体净化禁疗或睡眠；这是团队保护而非单挑优势，需要保留技能。',2.0],
  ['kiriko','junker-queen',0.7,'功能克制','铃可群体净化渣客女王大招「轰翻天」的禁疗与创伤效果，留好冷却属团队保护。',1.0],
  ['ana','roadhog',1.0,'功能克制','禁疗能限制呼吸器自疗，但路霸「废品压缩器」可吸收正面射弹并反轰；别往压缩器脸上丢，改砸墙/砸地或等交完再扔。',1.0],
  ['reaper','winston',0.6,'位置依赖','近身散射枪和自疗能快速压制温斯顿；但温斯顿常靠跳跃和屏障避战绕后切后排，别只盯着坦克追。',0.5],
  ['ramattra','reinhardt',0.8,'技能交互','天罚形态猛拳可穿透莱因哈特屏障，中近距离小优；但要防冲锋和裂地猛击。',1.5,{adj6:0.5}],
  ['dva','mauga',0.9,'技能交互','防御矩阵可在毛加开心脏过载时直接吞掉双机枪子弹、断掉吸血续航；高机动也方便抢高台。',1.5],
  ['sigma','mauga',0.8,'技能交互','动能俘获可吸收双机枪断毛加吸血，实验屏障还能隔断毛加与敌方治疗的视线。',1.5],
  ['mei','wrecking-ball',0.9,'功能克制','冰霜冲击枪持续减速破坏球动量，冰墙可封死撤退路线将其孤立集火，属团队功能克制。',3.5],
  ['roadhog','wrecking-ball',0.8,'功能克制','链钩可直接打断破坏球高速滚动并拉进己方火力圈；留钩抓进场或准备撤离的瞬间。',2.0],
  ['dva','tracer',0.6,'技能交互','防御矩阵可在脉冲炸弹飞行途中直接吞掉（仅限技能窗口，粘住后无法清除），推进器也可协助保后排。',1.0,{adj6:0}],
  ['mei','dva',0.6,'技能交互','近距离用主武器穿过矩阵，等她推进落地再用冰墙隔开支援；远距离冰锥会被矩阵挡住。',0.8],
  ['zarya','genji',1.0,'技能交互','主武器光束不能被反弹；距离和源氏撤离技能仍重要。',0.8],
  ['mei','genji',0.8,'技能交互','近距离喷射攻击不被反弹，减速能限制位移；冰锥则可能被反弹。',0.8],
  ['dva','pharah',0.8,'技能交互','矩阵可拦截飞行中的火箭，推进器可贴脸压制空中目标；不是持续免伤。',0.8],
  ['winston','widowmaker',0.8,'位置依赖','跳跃可绕过狙击视线，屏障可隔断部分火力；必须能跳到狙击位并有撤离路线。',0.8],
  ['winston','ashe',0.6,'位置依赖','跳跃加屏障有机会逼退远距离输出位置；短筒猎枪和队友保护可以反制。',0.6],
  ['ashe','pharah',0.8,'位置依赖','直射步枪更容易追击空中的目标；掩体、距离、命中率及敌方保护都可能改变结果。',0.8],
  // 第 3 批：2026 新英雄与重做英雄特殊机制
  ['sombra','illari',0.8,'技能交互','黑影已重做为支援：在线修复可直接黑掉治疗光塔，大招 EMP 破盾并沉默。',1.0],
  ['sombra','torbjorn',0.8,'技能交互','黑影已重做为支援：在线修复可直接黑掉炮台（6 秒独立冷却），大招 EMP 群体沉默并禁用部署物。',1.0],
  ['sombra','symmetra',0.7,'技能交互','在线修复可黑敌方哨戒炮等部署物，大招 EMP 可直接摧毁光子屏障。',1.0],
  ['sombra','baptiste',0.8,'技能交互','在线修复可针对敌方可部署物，大招 EMP 可破坏维生力场并沉默保人技能。',1.0],
  ['sombra','wrecking-ball',0,'版本提醒','黑影已重做为支援，普通技能不能黑敌方英雄，不再是破坏球常规克星；仅大招 EMP 能沉默打断。',0,{mutual:true}],
  ['sombra','doomfist',0,'版本提醒','黑影已重做为支援，普通技能不能黑敌方英雄，不再是铁拳常规克星；仅大招 EMP 能沉默打断。',0,{mutual:true}],
  ['domina','dva',0,'技能交互','光子马格南仅前半段低伤害持续光束能穿防御矩阵，后半段高伤收尾仍会被矩阵吃掉；金驭无纵向位移，D.Va 可飞越分段屏障绕后。',0,{mutual:true}],
  ['mizuki','tracer',0.9,'功能克制','缚魂锁链命中后直接原地拴住并限制位移，让猎空无法自由闪现，极易配合队友集火秒杀。',1.0],
  ['mizuki','wrecking-ball',0.9,'功能克制','缚魂锁链直接打断破坏球高速滚动力并限制移动范围，令其难以撤离。',2.5],
  ['mizuki','doomfist',0.8,'功能克制','缚魂锁链可限制末日铁拳的突进与撤离位移；注意保留替魂纸人防被先手。',1.5],
  ['widowmaker','jetpack-cat',0.9,'位置依赖','飞天猫现仅 200 血且常驻空中，用救生索拖队友时燃料变慢、路线更直，直射狙击可有效压制空域。',4.5],
  ['ashe','jetpack-cat',0.9,'位置依赖','飞天猫仅 200 血，开镜直射可强压空域，拖队友时移动路线更易预测。',1.0],
  ['cassidy','jetpack-cat',0.9,'位置依赖','飞天猫仅 200 血，中距离直射点射可快速逼退或击落，拖队友时更好打。',1.0],
  ['soldier-76','jetpack-cat',0.8,'位置依赖','飞天猫仅 200 血，持续跟枪可限制她在开阔空域悬停与运输队友。',1.0],
  ['jetpack-cat','reinhardt',0.8,'位置依赖','常驻高速飞行滞空，纯地面近战的莱因哈特几乎摸不到她，可安全持续消耗和支援。',1.0],
  ['jetpack-cat','brigitte',0.8,'位置依赖','常驻自由滞空让近战布丽吉塔极难碰到，可稳定在安全高度拉扯。',1.0],
  ['doctrine','roadhog',0.6,'大招窗口','大招救赎恩典按比例削减最大生命值，对路霸这类大血池威胁极大；平时本体怕链钩，需留好位移。',0.8],
  ['doctrine','winston',0.5,'大招窗口','大招救赎恩典可大幅削减温斯顿（含开大原始暴怒）的最大生命值；但温斯顿容易直接跳走脱战。',0.6],
  ['doctrine','wrecking-ball',0.5,'大招窗口','大招救赎恩典按比例削最大血量对破坏球有效，但破坏球高机动容易直接滚走脱战。',0.6],
  ['vendetta','dva',0.9,'技能交互','近战光束巨剑无视防御矩阵，贴脸压制 D.Va 很强；D.Va 需靠推进器拉高台和距离。',1.0],
  ['pharah','vendetta',1.0,'位置依赖','高空滞空完全压制近战输出斩仇，斩仇很难在空中稳定威胁法老之鹰。',1.0],
  ['vendetta','zarya',0,'风险提示','双方正常对位，别盲信击杀分：斩仇重砍节奏固定，容易给查莉娅双盾送满能量被反杀。',-4.5,{mutual:true,adj6:-3.5}],
  ['dmon','dva',0.9,'技能交互','等离子剑近战无视防御矩阵，屏障可挡微型飞弹；但 D.Mon 助推器只能水平突进，怕 D.Va 抢高台拉扯。',1.0],
  ['ramattra','dmon',0.8,'技能交互','天罚形态猛拳可直接穿透 D.Mon 的强力屏障，正面近战压制有效。',1.5],
  ['hudson','wrecking-ball',1.2,'功能克制','大摆拳直接刹停并 50% 减速破坏球，雨伞可挡撞击，是破坏球公认大克星。',2.0],
  ['doomfist','hudson',0.8,'技能交互','火箭重拳可直接突破哈德逊的挡雨伞并击退打断，避免被近身连招。',1.5],
  ['reinhardt','hudson',0.8,'技能交互','烈焰打击（E）可直接穿透哈德逊的挡雨伞，近身锤击也便于压制其站位。',1.5],
];
const mechanicIndex = new Map();
for(const [a,b,value,kind,reason,adj=0,opts={}] of MECHANIC_ROWS){
  const rule = {winner:a, loser:b, value, kind, reason, adj, adj6:opts.adj6, mutual:!!opts.mutual, tag:opts.tag||'', reviewed:MECHANIC_REVIEW};
  mechanicIndex.set(a+'|'+b,rule); mechanicIndex.set(b+'|'+a,rule);
}
// 原创通用技能条件，只从当前 OWPick 已有官网技能描述确认（仅做文字提醒，不额外改分）。
const TRAIT_REVIEW='2026-12-31';
const abilityHas=(id,name,pattern)=>(heroInfo(id)?.ab||[]).some(row=>row[0]===name&&pattern.test(row[1]));
const BEAM_TRAITS={zarya:['粒子炮',/光束/],symmetra:['光子发射器',/光束/],moira:['生化之触',/光束/],winston:['特斯拉炮',/电能武器/],mei:['冰霜冲击枪',/范围喷射/]};
const PROJECTILE_GUARD={dva:['防御矩阵',/飞射物/],genji:['闪',/飞射物/],sigma:['动能俘获',/子弹/],orisa:['标枪旋击',/飞射物/],roadhog:['废品压缩器',/射弹/]};
const traitMatches=(table,id)=>!!table[id]&&abilityHas(id,...table[id]);
function derivedMechanic(a,b){
  for(const [winner,loser] of [[a,b],[b,a]]){
    let reason='';
    if(traitMatches(BEAM_TRAITS,winner)&&traitMatches(PROJECTILE_GUARD,loser))
      reason='指定的持续光束、喷射或电弧可绕过对方的飞射物防御；仅在有效射程和该技能窗口内成立，不代表整体绝对克制。';
    else if(traitMatches(BEAM_TRAITS,winner)&&loser==='mizuki'&&abilityHas(loser,'护魂结界',/吸收.*射弹/))
      reason='光束或电弧可穿透瑞稀大招「护魂结界」（结界只吸收外部射弹）；仅限大招窗口，不代表整体克制。';
    else if(winner==='cassidy'&&abilityHas(winner,'闪光弹',/无法使用位移/)&&
      ((loser==='wrecking-ball'&&abilityHas(loser,'工程抓钩',/摆动/))||(loser==='tracer'&&abilityHas(loser,'闪现',/传送|位移|移动/))||(loser==='genji'&&abilityHas(loser,'影',/冲刺/))||(loser==='doomfist'&&abilityHas(loser,'裂地重拳',/冲|击/))))
      reason='短距离闪光弹可限制位移，属关键技能窗口反制（对铁拳等需防格挡反制），不算全面硬克。';
    if(reason)return {winner,loser,value:.45,adj:0,mutual:false,tag:'',kind:'技能条件',reason,reviewed:TRAIT_REVIEW,derived:true,corroborates:false};
  }
  return null;
}
/** 仅在角色识别存在时返回独立机制提示。任何一方在复核日后有可见平衡改动就暂停加分、留待复核。 */
function mechanicalEvidence(a,b){
  if(!H[a] || !H[b] || a===b) return null;
  const rule = mechanicIndex.get(a+'|'+b)||derivedMechanic(a,b); if(!rule) return null;
  const reviewed = is6() ? MECHANIC_REVIEW_6V6 : rule.reviewed;
  const stale = [a,b].some(id=>modePatches(id).some(p=>p.k==='balance' && p.d>reviewed));
  const correction = is6() ? rule.adj6 ?? rule.adj : rule.adj;
  const direction = rule.mutual || (is6() && rule.adj6===0) ? 0 : (a===rule.winner ? 1 : -1);
  const adj = stale || !correction ? 0 : (a===rule.winner ? correction : -correction);
  return {...rule, reviewed, direction, stale, score:stale?0:direction*rule.value, adj};
}
function mechAdjust(a,b){
  return mechanicIndex.has(a+'|'+b) ? mechanicalEvidence(a,b)?.adj ?? 0 : 0;
}

/* 搭档协同：两个英雄在同一队时，比各自平时多赢的百分点（Counterwatch 搭档统计，已扣掉英雄本身强弱；同队不到 200 场的组合没有） */
let SYN = null;
// 这份搭档统计没有独立的 6v6 样本，双坦提示另看 duo()。
const bothTank = (a, b) => H[a] && H[b] && H[a].role === 'tank' && H[b].role === 'tank';
const S = (a, b) => is6() ? null : tget(SYN, a, b);
const hasSyn = () => !is6() && !!SYN;
/* 英雄强度：Counterwatch 梯队榜，{wr 胜率（已按场次向 50% 收缩）, pr 出场率 %, t 梯队 S~F, n 场次}；各模式独立 */
let STATS = null;
const hasStats = () => !!STATS?.[patchMode()] || rankActive();
/* 分段位的英雄强度：暴雪官网英雄统计（竞技职责排位，只有 5v5，只有胜率 / 出场率，没有克制关系）。
   rankStats = {src, ranks: ['bronze', …], h: {id: [[胜率, 出场率] | null, …]}}。
   选了段位区间（cfg.rankLo ~ cfg.rankHi，段位序号 0~7；rankLo 为 null = 全部）并且是 5v5 时，版本强度改用这个区间的：
   每个段位的胜率先按出场率向 50% 收缩（出场率 1% 收一半，冷门英雄不会因为运气排到前面），再把区间里的段位平均；
   梯队字母按 Counterwatch 的分界算。对阵胜率单独读取韩国官网数据 */
let RANKST = null, rankCache = null;
const RANK_CN = ['青铜', '白银', '黄金', '白金', '翡翠', '钻石', '大师', '宗师与英杰'];
const RANK_SHRINK = 1;   // 出场率（%）的先验：wr' = 50 + (wr − 50) × pr / (pr + 1)
const TIER_CUT = [['S', 53], ['A', 51.5], ['B', 50], ['C', 48.5], ['D', 47]];   // 和 Counterwatch 梯队榜的分界差不多，其余为 F
const tierOf = wr => (TIER_CUT.find(c=>wr >= c[1]) || ['F'])[0];
const hasRank = () => !!RANKST || !!nexon;
/** 当前选的段位区间 [lo, hi]（序号），没选 / 没数据返回 null */
function rankRange(){
  if(cfg.rankLo == null) return null;
  const n = RANK_CN.length, lo = Math.max(0, Math.min(n-1, +cfg.rankLo || 0)), hi = cfg.rankHi == null ? lo : Math.max(0, Math.min(n-1, +cfg.rankHi));
  return lo <= hi ? [lo, hi] : [hi, lo];
}
/** 段位区间的中文：「钻石」「钻石 ~ 宗师」；没选返回 '' */
function rankText(){ const r = rankRange(); return !r ? '' : r[0] === r[1] ? RANK_CN[r[0]] : `${RANK_CN[r[0]]} ~ ${RANK_CN[r[1]]}`; }
/** 现在版本强度是不是用分段位的（选了段位、5v5） */
const rankActive = () => !!rankRange() && !is6();
// Nexon 的第 0 档是官网全部段位，1–8 为青铜到宗师与英杰。
// w 是官网的对阵权重，不是整数场数。缺任一所选档就不合并。
function matchupTotals(a,b){
  if(is6() || !nexon || a===b || !H[a] || !H[b]) return null;
  const range=rankRange();
  if(cfg.rankLo!=null && !range) return null;
  const [lo,hi]=range ? range.map(i=>i+1) : [0,0];
  let wins=0, weight=0;
  for(let i=lo;i<=hi;i++){
    const row=nexon.tiers[i]?.[a]?.[b];
    if(!Array.isArray(row) || !Number.isFinite(row[0]) || !Number.isFinite(row[1]) ||
       row[1]<=0 || row[0]<0 || row[0]>row[1]) return null;
    wins+=row[0]; weight+=row[1];
  }
  return weight>0 ? [wins,weight] : null;
}
function matchup(a,b){
  const row=matchupTotals(a,b);
  return row ? row[0]/row[1]*100 : null;
}
const wrCenterCache = new Map();
function wrCenter(){
  const range=rankRange();
  const key=range ? range[0]+'-'+range[1] : 'all';
  if(wrCenterCache.has(key)) return wrCenterCache.get(key);
  const fn=buildRoleCenter((a,b)=>{
    const ab=matchupTotals(a,b), ba=matchupTotals(b,a);
    if(!ab || !ba) return null;
    // 先合并所选档，先验只加一次。反向使用同一份概率的补数。
    const [wins,weight]=a<b ? ab : ba;
    const p=(wins+WR_PRIOR/2)/(weight+WR_PRIOR);
    return a<b ? p : 1-p;
  });
  wrCenterCache.set(key,fn);
  return fn;
}
/** 韩服分段对阵胜率净差（百分点）：按职责双向扣除双方在当前段位的平时胜率基线，正反对称 */
function wrEdge(a,b){
  if(is6() || !nexon || a===b || !H[a] || !H[b]) return null;
  return wrCenter()(a,b);
}
function M(a,b){
  const wr=wrEdge(a,b), duel=duelEdge(a,b);
  if(wr==null){
    if(duel==null || (!is6() && rankRange()!=null)) return null;
    return DUEL_WEIGHT_6V6*duel + TEAM_WEIGHT_6V6*(teamEdge(a,b) ?? 0) + mechAdjust(a,b);
  }
  const base=duel==null ? wr : DUEL_WEIGHT*duel + WR_WEIGHT*wr;
  return base + TEAM_WEIGHT*(teamEdge(a,b) ?? 0) + mechAdjust(a,b);
}
function matchupSource(pairs=[]){
  if(is6()) return has6() ? '6v6 · 全段位实测' : '6v6 · 数据不足';
  const rank=rankText() || '全段位';
  const fallback=pairs.filter(p=>p.wrEdge==null && p.duel!=null).length;
  if(!rankActive() && META5?.observed && (!nexon || fallback))
    return rank+' · '+(fallback && fallback<pairs.length?'部分对位':'')+'暂缺韩服数据（仅对位击杀 + 同场死亡）';
  if(!nexon) return rank+' · 数据不足';
  return rank+' · '+nexon.date+(META5?.observed ? ' + 对位击杀 + 同场死亡' : '');
}
/** 改段位区间：lo = null 为全部 */
function setRank(lo, hi){ cfg.rankLo = lo == null ? null : +lo; cfg.rankHi = lo == null ? null : (hi == null ? +lo : +hi); rankCache = null; wrCenterCache.clear(); OW.util.saveCfg(); emit('prefs', 'rank'); }
function rankStat(id){
  const r = rankRange(); if(!r || !RANKST) return null;
  const key = r.join('-');
  if(!rankCache || rankCache.key !== key){
    const m = {};
    for(const h in RANKST.h){
      const vs = RANKST.h[h].slice(r[0], r[1]+1).filter(Boolean); if(!vs.length) continue;
      const wr = vs.reduce((s,v)=>s + 50 + (v[0]-50) * v[1] / (v[1] + RANK_SHRINK), 0) / vs.length;
      const pr = vs.reduce((s,v)=>s + v[1], 0) / vs.length;
      m[h] = {wr: Math.round(wr*10)/10, pr: Math.round(pr*10)/10, t: tierOf(wr), n: 0, rank: true};
    }
    rankCache = {key, m};
  }
  return rankCache.m[id] || null;
}
const heroStat = id => rankActive() ? rankStat(id) : STATS?.[patchMode()]?.[id] || null;
const statMode = id => rankActive() ? rankText() : patchMode();
/** 版本强度的来源说明（鼠标悬停 / 推荐偏好里用） */
const statSrc = () => rankActive() ? `暴雪官网英雄统计 · ${rankText()}（竞技职责排位，出场率低的已向 50% 收缩）` : 'Counterwatch 梯队榜 · 全段位（场次少的已向 50% 收缩）';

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
  if(!validHero(h) || H[h.id]) return false;
  const nh = {id:h.id, en:h.en, cn:h.cn, role:h.role, sub:h.sub, new:true, nodata:true};
  HEROES.push(nh); H[h.id]=nh; clearMatchupCaches(); return true;
}
let dataStatus = '';
const setStatus = t => { dataStatus = t; emit('dataStatus', t); };
const FIRST_WAIT = 1500;   // 第一个地址等这么久没拿到，就同时试后面几个
const FETCH_MS = 8000;     // 每个地址最多等这么久
/* 入口数据验证（本地/缓存/网络共用）。缺失可选字段的旧文件照常读；
   提供了可选字段却形状不对的文件不接收，避免使用到坏的表或详情。 */
const record = v => v!=null && typeof v==='object' && !Array.isArray(v);
const cleanId = v => typeof v==='string' && /^[a-z0-9][a-z0-9-]*$/.test(v) && !(v in Object.prototype) && v!=='prototype';
const goodText = v => typeof v==='string' && !!v.trim();
const optional = (v, fn) => v==null || fn(v);
const finite = v => typeof v==='number' && Number.isFinite(v);
const scoreNum = v => finite(v) && Math.abs(v)<=1e6;  // 防止运算溢出；不把业务评分门槛写进格式校验
const percent = v => finite(v) && v>=0 && v<=100;
const nonneg = v => finite(v) && v>=0;
const validHero = h => record(h) && cleanId(h.id) && goodText(h.cn) && optional(h.en,goodText) &&
  ['tank','damage','support'].includes(h.role) && optional(h.sub,cleanId);
function listValid(a, fn){
  if(!Array.isArray(a)) return false;
  for(let i=0;i<a.length;i++) if(!Object.hasOwn(a,i) || !fn(a[i],i)) return false;
  return true;
}
function dictionary(v, fn){
  return record(v) && Object.entries(v).every(([id,x])=>cleanId(id)&&fn(x,id));
}
function square(table,n,cell){
  return Array.isArray(table) && table.length===n &&
    listValid(table,(row,i)=>Array.isArray(row) && row.length===n &&
      listValid(row,(v,j)=> v===null || (i!==j && cell(v))));
}
function pairedScores(table,n,sign){
  if(!square(table,n,scoreNum)) return false;
  for(let i=0;i<n;i++)for(let j=0;j<i;j++){
    const a=table[i][j],b=table[j][i];
    if((a===null)!==(b===null) || (a!==null && Math.abs(a-sign*b)>1e-8)) return false;
  }
  return true;
}
const metaRow = v => Array.isArray(v) && [3,4].includes(v.length) && listValid(v,(x,i)=>
  i<2 ? optional(x,percent) : i===2 ? optional(x,x=>Number.isSafeInteger(x)&&x>=0) : scoreNum(x));
const validStats = v => record(v) && ['5v5','6v6'].every(mode=>optional(v[mode],m=>dictionary(m,s=>
  record(s) && percent(s.wr) && optional(s.pr,percent) && optional(s.n,nonneg) && optional(s.t,t=>typeof t==='string'&&/^[SABCDF]$/.test(t)))));
const validRankStats = v => record(v) && dictionary(v.h,row=>Array.isArray(row) && row.length===8 &&
  listValid(row,r=>r===null || (Array.isArray(r)&&r.length===2&&listValid(r,percent)))) &&
  optional(v.ranks,r=>Array.isArray(r)&&r.join('|')==='bronze|silver|gold|platinum|emerald|diamond|master|grandmaster');
function validMaps(maps){
  const ids=new Set();
  return listValid(maps,m=>record(m) && cleanId(m.id) && !ids.has(m.id) && ids.add(m.id) &&
    goodText(m.cn) && optional(m.en,goodText) && typeof m.mode==='string' &&
    dictionary(m.b,scoreNum) && optional(m.arch,a=>Array.isArray(a)&&a.length===3&&listValid(a,x=>optional(x,percent))));
}
const validHeroInfo = v => record(v) && optional(v.hp,h=>record(h)&&['health','armor','shields'].every(k=>optional(h[k],nonneg))) &&
  optional(v.ab,a=>listValid(a,x=>Array.isArray(x)&&x.length>=2&&typeof x[0]==='string'&&typeof x[1]==='string')) &&
  optional(v.pk,a=>listValid(a,x=>Array.isArray(x)&&x.length>=4&&['minor','major'].includes(x[0])&&
    [1,2,3].every(i=>typeof x[i]==='string')&&optional(x[4],x=>typeof x==='string')));
const validPatches = v => listValid(v,p=>record(p)&&typeof p.d==='string'&&typeof p.m==='string'&&
  listValid(p.g,g=>Array.isArray(g)&&g.length>=2&&typeof g[0]==='string'&&
    listValid(g[1],l=>Array.isArray(l)&&l.length>=2&&typeof l[0]==='string'&&optional(l[1],scoreNum))));
function validRankMapStats(v){
  if(!v||typeof v.period!=='string'||!v.maps||typeof v.maps!=='object'||Array.isArray(v.maps))return false;
  return Object.values(v.maps).every(m=>m&&typeof m==='object'&&!Array.isArray(m)&&Object.entries(m).every(([k,x])=>
    /^([0-7])$/.test(k)&&x&&typeof x.period==='string'&&Number.isFinite(Date.parse(x.updatedAt))&&x.h&&typeof x.h==='object'&&!Array.isArray(x.h)&&
    Object.values(x.h).every(a=>Array.isArray(a)&&a.length===3&&Number.isFinite(a[0])&&Math.abs(a[0])<=100&&Number.isFinite(a[1])&&a[1]>=0&&a[1]<=100&&a[2]===3)));
}
function validNexon(v){
  if(!record(v) || v.source!=='https://overwatch.nexon.com/hero/rate/reaper' ||
     !optional(v.season,goodText) || typeof v.date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.date) ||
     !Array.isArray(v.tiers) || v.tiers.length!==9) return false;
  for(const tier of v.tiers){
    if(!record(tier)) return false;
    for(const [a,opps] of Object.entries(tier)){
      if(!cleanId(a) || !record(opps)) return false;
      for(const [b,row] of Object.entries(opps)){
        if(!cleanId(b) || a===b || !Array.isArray(row) || row.length!==2 ||
           !finite(row[0]) || !finite(row[1]) || row[1]<=0 || row[0]<0 || row[0]>row[1]) return false;
      }
    }
  }
  return true;
}
function okData(d){
  if(!record(d) || !Array.isArray(d.heroes) || !d.heroes.length || d.heroes.length>512 ||
     !listValid(d.heroes,validHero) || new Set(d.heroes.map(h=>h.id)).size!==d.heroes.length) return false;
  const n=d.heroes.length;
  if(!pairedScores(d.matrix,n,-1) || !optional(d.matrix6,m=>pairedScores(m,n,-1)) ||
     !optional(d.synergy,m=>pairedScores(m,n,1))) return false;
  if(!optional(d.counterMeta,c=>record(c)&&['5v5','6v6'].every(mode=>optional(c[mode],m=>square(m,n,metaRow)))) ||
     !optional(d.counterMetaSource,c=>record(c)&&['5v5','6v6'].every(mode=>optional(c[mode],v=>typeof v==='string')))) return false;
  return optional(d.stats,validStats) && optional(d.rankStats,validRankStats) && optional(d.rankMapStats,validRankMapStats) && optional(d.nexon,validNexon) && optional(d.maps,validMaps) &&
    optional(d.info,v=>dictionary(v,validHeroInfo)) && optional(d.patches,v=>dictionary(v,validPatches)) &&
    optional(d.estimated,v=>listValid(v,cleanId)) && optional(d.nodata,v=>listValid(v,cleanId)) &&
    optional(d.datasetStatus,v=>record(v)&&Object.values(v).every(x=>record(x)&&
      ['refreshed','retained','unavailable','unknown'].includes(x.status)&&optional(x.updatedAt,v=>typeof v==='string'))) &&
    optional(d.updated,v=>typeof v==='string') && optional(d.updatedAt,v=>typeof v==='string') &&
    optional(d.source,v=>typeof v==='string');
}
/** 比较新旧，只在双方有精确时间时使用秒级比较。旧日期-only 文件仍可用；
   同一天无法核实更早或更晚时优先选有真实时刻的文件，绝不拿日期估计值覆盖精确文件。 */
function freshness(d){
  const exact=exactTime(d?.updatedAt);
  if(Number.isFinite(exact)) return {exact,day:Math.floor(exact/864e5)};
  const date=d?.updated;
  if(typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date)){
    const t=Date.parse(date+'T00:00:00Z');
    if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date) return {exact:NaN,day:Math.floor(t/864e5)};
  }
  return {exact:NaN,day:NaN};
}
const nexonDate = d => validNexon(d?.nexon) ? d.nexon.date : '';
function compareFreshness(a,b){
  const x=freshness(a),y=freshness(b);
  if(!Number.isFinite(x.day)) return Number.isFinite(y.day)?-1:0;
  if(!Number.isFinite(y.day)) return 1;
  if(x.day!==y.day) return Math.sign(x.day-y.day);
  if(Number.isFinite(x.exact)&&Number.isFinite(y.exact)&&x.exact!==y.exact) return Math.sign(x.exact-y.exact);
  const exactDiff=Number(Number.isFinite(x.exact))-Number(Number.isFinite(y.exact));
  if(exactDiff) return exactDiff;
  const na=nexonDate(a), nb=nexonDate(b);
  return na===nb ? 0 : na>nb ? 1 : -1;
}
const cacheData = () => { const d=store.get('owpick.remoteData',null); return okData(d)?d:null; };
const errText = e => e && e.name === 'AbortError' ? '连接超时' : (e && e.message) || '出错了';
/** 从一组地址里拿数据：先试第一个，它 wait 毫秒还没拿到（或已经失败）就同时试剩下的，谁先拿到格式对的数据就用谁，其余的取消。
   返回 {d: 数据, src: 用的哪个地址 {name, url}}；全部失败时抛错，错误信息列出每个地址怎么失败的 */
function fetchFirst(list, {wait=FIRST_WAIT, ms=FETCH_MS, minData=null}={}){
  return new Promise((resolve, reject)=>{
    const acs = [], errs = [], old = [];
    let done = false, restOn = false, timer = null;
    const finish = () => { done = true; clearTimeout(timer); acs.forEach(a=>a.abort()); };
    const one = src => {
      const ac = new AbortController(), t = setTimeout(()=>ac.abort(), ms);
      acs.push(ac);
      fetch(src.url, {cache:'no-cache', signal:ac.signal})
        .then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(d=>{
          if(!okData(d)) throw new Error('格式不对');
          if(done) return;
          if(minData && compareFreshness(d,minData)<=0){
            // CDN 返回旧批次或相同批次，不取消尚可能给出更新数据的其他节点。
            old.push({d,src});
            throw new Error('已有同批或更新数据');
          }
          finish(); resolve({d, src});
        })
        .catch(e=>{
          if(done) return;
          errs.push(src.name + ' ' + errText(e));
          if(!restOn) startRest();       // 第一个直接失败了，不用等满 1.5 秒
          if(errs.length >= list.length){
            finish();
            if(old.length){
              const latest=old.reduce((a,b)=>compareFreshness(b.d,a.d)>0?b:a);
              reject(Object.assign(new Error('没有更新批次'),{code:'NO_NEW_DATA',latest}));
            }else reject(new Error(list.length > 1 ? errs.join('；') : errText(e)));
          }
        })
        .finally(()=>clearTimeout(t));
    };
    const startRest = () => { if(restOn || done) return; restOn = true; clearTimeout(timer); list.slice(1).forEach(one); };
    if(!list.length){ reject(new Error('没有地址')); return; }
    one(list[0]);
    if(list.length > 1) timer = setTimeout(startRest, wait); else restOn = true;
  });
}
// 保留独立有效来源中最新一份。当前已验证的数据，不因缓存或网络失败倒退。
function restoreNewest(){
  const cached=cacheData(), local=okData(window.OWPICK_DATA)?window.OWPICK_DATA:null;
  const best=!local || (cached && compareFreshness(cached,local)>0) ? cached : local;
  if(best && (!okData(DATA) || compareFreshness(best,DATA)>0)) useData(best,best===local?'本地':'在线缓存');
  return okData(DATA)?DATA:null;
}
async function loadRemoteData(){
  const list = dataSources(cfg.dataUrl);
  if(!list.length) return false;
  const current=restoreNewest();
  try{
    const {d, src} = await fetchFirst(list,{minData:current});
    lastFail = false;
    // 等待网络时另一轮更新可能已经完成；提交之前再比较当前及缓存。
    const newest=restoreNewest();
    if(newest && compareFreshness(d,newest)<=0){
      setStatus(`本地数据更新，未替换（${src.name} 上是 ${dataDay(d,true)}）`);
      return false;
    }
    if(!useData(d, '在线')) throw new Error('格式不对');
    store.set('owpick.remoteData', d);
    setStatus(`已更新：${dataDay(d, true)}（${src.name}）`);
    return true;
  }catch(e){
    restoreNewest();
    if(e?.code==='NO_NEW_DATA'){
      lastFail=false;
      const {d,src}=e.latest;
      setStatus(`本地数据更新，未替换（${src.name} 上是 ${dataDay(d,true)}）`);
    }else{
      lastFail=true;
      setStatus('在线数据获取失败：'+errText(e));
    }
    return false;
  }
}
/** 生成时间 t 之后，下一次定时任务的时间（UTC 20:17）：在这之前不可能有新一批数据 */
function nextRun(t){
  const x = new Date(t);
  let b = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), CRON_H, CRON_M);
  if(b <= t) b += 864e5;
  return b;
}
/** 网页版用：data.js 和 data.json 是同一次生成、一起放在 Pages 上的，
   本地这份已经是最新一批（还没到下一次定时任务，最多约 1 天）就不再下载一遍 data.json；更旧或用户自己填了地址才拉 */
function localFresh(now=Date.now()){
  const L = LOCAL, t = dataTime(L);
  return !!L && DATA === L && !isNaN(t) && now < nextRun(t);
}
function loadRemoteIfStale(){
  const list = dataSources(cfg.dataUrl);
  if(!list.length) return Promise.resolve(false);
  if(list[0].url === OW.util.DEFAULT_DATA_URL && localFresh()){ lastFail = false; setStatus(`已是最新：${dataDay(DATA, true)}（网页自带）`); return Promise.resolve(false); }
  return loadRemoteData();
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
/** 启动时：在有效的本地数据与缓存中选最新一份。 */
function initData(){
  if(restoreNewest()) return true;
  DATA = {heroes:[], matrix:[], estimated:[]};
  emit('data', {label:'', text:badgeText()});
  return false;
}

/* ---------- 地图权重 ---------- */
const MAP_W = 2.5;   // 地图加成（百分点）的原始权重，识别敌人后并入辅助调整
const MODE_CN ={control:'占领', escort:'运载目标', hybrid:'攻击 / 护送', push:'机动推进', flashpoint:'闪点作战', clash:'交锋', 'payload-race':'运载竞速', assault:'攻防作战', stadium:'角斗领域（快速 / 竞技里没有）'};
const ARCH_CN = ['远程消耗', '推进', '突进'];
const SUB_CN = {initiator:'先手型', stalwart:'阵地型', bruiser:'重锤型', sharpshooter:'狙击型', flanker:'侧袭型', specialist:'专家型',
  recon:'侦察型', tactician:'战术型', medic:'医疗型', survivor:'生存型'};
const mapList = () => (DATA.maps && DATA.maps.length ? DATA.maps : LOCAL?.maps) || [];
const curMap = () => mapList().find(m=>m.id===cfg.map) || null;
/** 当前是否启用地图加成（选了图、开关打开、5v5；6v6 没有地图数据） */
const mapActive = () => !!curMap() && cfg.mapOn && cfg.slots < 6;
// 原创且保守的地图特征：这些运载图存在著名长枪线，但不知道玩家当前点位，故只减少条件性经验优势。
const LONG_SIGHTLINES=new Set(['circuit-royal','havana','junkertown']);
const NEAR_APPROACH=new Set(['lucio','reaper','moira']);
const DISTANT_ANGLES=new Set(['widowmaker','ashe','hanzo','zenyatta']);
function mapCondition(a,b,experience){
  if(!mapActive()||cfg.mapConditions===false||!experience||!LONG_SIGHTLINES.has(curMap()?.id))return null;
  const [winner,loser]=experience>0?[a,b]:[b,a];
  if(!NEAR_APPROACH.has(winner)||!DISTANT_ANGLES.has(loser))return null;
  // 当前地图有长枪线，不等于实时站位；不修改原始统计，不影响直接技能规则。
  return {factor:.65,reason:'地图存在长枪线，需安全接近目标；近身经验优势暂降权（实际点位未知）',map:curMap().id};
}
function mapBonusDetail(id){
  const m=curMap(), raw=m?.b?.[id];
  const rm=DATA?.rankMapStats;
  if(m&&rankActive()&&rm?.maps?.[m.id]){
    const latest=(Object.values(DATA?.patches||{}).flat().filter(p=>p.k==='balance'&&(p.m==='5v5'||p.m==='all')).map(p=>p.d).sort().at(-1)||'unknown');
    if(rm.period!==latest)return {value:Number.isFinite(raw)?raw:0,source:'全段位地图加成（分段位地图版本待更新）',ranked:false};
    const [lo,hi]=rankRange(), rows=[];
    for(let i=lo;i<=hi;i++){
      const snapshot=rm.maps[m.id][i], row=snapshot?.h?.[id];
      if(!snapshot||snapshot.period!==rm.period||!Number.isFinite(Date.parse(snapshot.updatedAt))||Date.now()-Date.parse(snapshot.updatedAt)>10*864e5||
        !Array.isArray(row)||!Number.isFinite(row[0])||!Number.isFinite(row[1])||row[2]!==3)break;
      // 出场率是样本量代理而非真实场次；当前版本的地图差值更保守。
      rows.push(row[0]*row[1]/(row[1]+2));
    }
    if(rows.length===hi-lo+1)return {value:Math.round(rows.reduce((s,x)=>s+x,0)/rows.length*10)/10,source:'暴雪当前版本分段位地图差值（非对位统计）',ranked:true};
  }
  return {value:Number.isFinite(raw)?raw:0,source:Number.isFinite(raw)?'Counterwatch 全段位地图加成（已按样本折扣）':'暂无本图加成数据',ranked:false};
}
/** 英雄在当前地图的加成（百分点，已按场次打折） */
const mapBonus = id => mapBonusDetail(id).value;
/** 换地图（'' = 不选），界面收到 map 事件后刷新 */
function setMap(id, source='manual'){
  cfg.map = id;
  cfg.mapSource = id ? source : '';
  OW.util.saveCfg(); emit('map', {source});
}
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
const heroInfo = id => (DATA.info && DATA.info[id]) || LOCAL?.info?.[id] || null;
const heroPatches = id => (DATA.patches || LOCAL?.patches || {})[id] || [];
const patchMode = () => cfg.slots >= 6 ? '6v6' : '5v5';
/** 当前模式（5v5 / 6v6）下的改动，错误修正两种模式都算 */
const modePatches = id => heroPatches(id).filter(p=>p.m===patchMode() || p.m==='all');
const daysAgo = d => (Date.now() - new Date(d+'T00:00:00').getTime()) / 864e5;
/** 改动方向汇总：>0 偏加强，<0 偏削弱 */
const patchDir = p => p.g.reduce((s,g)=>s + g[1].reduce((t,l)=>t+(l[1]||0), 0), 0);
// 威能列表 [级别, 英文名, 中文名, 说明, 图标]；在线数据是旧版本时退回本地 data.js
const heroPerks = id => (DATA.info && DATA.info[id] && DATA.info[id].pk) || LOCAL?.info?.[id]?.pk || null;
/** 页面底部那段数据来源说明 */
function footText(pairs=[]){
  const source=matchupSource(pairs);
  const weight=v=>Math.round(100*v)+'%';
  const direct=weight(DUEL_WEIGHT_6V6)+' 对位击杀 + '+weight(TEAM_WEIGHT_6V6)+' 同场死亡';
  const team=' + '+weight(TEAM_WEIGHT)+' 同场死亡';
  const parts=[];
  if(is6()) parts.push(direct);
  else {
    const fallback=!rankActive() && (!nexon || pairs.some(p=>p.wrEdge==null));
    if(nexon && META5?.observed && (!pairs.length || pairs.some(p=>p.wrEdge!=null && p.duel!=null)))
      parts.push(weight(DUEL_WEIGHT)+' 对位击杀 + '+weight(WR_WEIGHT)+' 韩服胜率'+team);
    if(nexon && (!META5?.observed || pairs.some(p=>p.duel==null)))
      parts.push('缺击杀时用 100% 韩服胜率'+team);
    if(fallback && META5?.observed) parts.push('缺韩服时用 '+direct);
  }
  if(!parts.length || source.includes('数据不足')) return source+'。缺数据不估算。';
  return source+'。综合分按净值计算，'+parts.join('，')+'，再加机制纠偏。同场死亡指同场时对方占双方死亡的比例，缺项不加分。'
    +(!is6() && nexon && (!pairs.length || pairs.some(p=>p.wrEdge!=null)) ? '韩服胜率展示官网原值，评分时按权重合并并减弱小样本影响。指定段位缺档不估算。' : '');
}

OW.data = {
  get DATA(){ return DATA; }, HEROES, H, IDX, useData, initData, badge, badgeText, get status(){ return dataStatus; },
  OLD_DAYS, dataTime, dataDay, dataAge, datasetInfo, compareFreshness, nextRun, fetchFirst, localFresh, loadRemoteIfStale,
  makeTable, tget, is6, has6, M, WR_WEIGHT, DUEL_WEIGHT, TEAM_WEIGHT, WR_PRIOR, DUEL_WEIGHT_6V6, TEAM_WEIGHT_6V6, teamStats, teamEdge, wrEdge, duelStats, relativeDuel, duelEdge, counterEvidence, recM, mechanicalEvidence, mechAdjust, MECHANIC_CAP, MECHANIC_REVIEW, MECHANIC_REVIEW_6V6, S, hasSyn, hasStats, heroStat, statMode, statSrc,
  RANK_CN, TIER_CUT, tierOf, hasRank, rankRange, rankText, rankActive, matchup, matchupSource, setRank, rankStat,
  COMPS, STYLE_CN, STYLE_SHORT, SUB_STYLE, heroStyle, teamStyle, BEATS, beatenBy, styleEdge, DUOS, duoType, duo,
  addRosterHero, loadRemoteData, checkRoster,
  MAP_W, MODE_CN, ARCH_CN, SUB_CN, mapList, curMap, mapActive, mapBonus, mapBonusDetail, mapCondition, setMap, mapHint,
  GUIDES, RECENT_DAYS, heroInfo, heroPatches, patchMode, modePatches, daysAgo, patchDir, heroPerks, footText,
};
})();
