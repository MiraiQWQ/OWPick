/* OWPick 共用核心 · 我的英雄记录 → 熟练度、自动英雄池
   每张新截图认出“我”那一行时，记一笔 [时间, 我的英雄, 对局详情]。同一局的截图归在一起（对面一下变了很多人、
   隔了 20 分钟以上、5v5/6v6 变了、点了“清空阵容”，就算新的一局）。
   一局里按时间分份额：相邻两张是同一个英雄，中间这段时间算它的；换了英雄，中间这段两边各一半；每张截图另算 1 分钟。
   开局随便选、很快换掉的英雄只分到一点点。熟练度 = 各局份额加起来，越早的局打折越多（每 30 局减半）。
   至少 3 局里份额 ≥ 25%、而且熟练度 ≥ 1.5 的英雄自动进英雄池；记录不满 5 局时先不自动加。
   存在 localStorage owpick.history：{games:[{n: 每队人数, shots:[[时间, 英雄, 详情?]...], map?: 地图 id}]} */
'use strict';
(function(){
const OW = window.OW;
const {store, cfg, saveCfg, emit} = OW.util;
const D = OW.data, H = D.H;

const HIST_KEY = 'owpick.history', HIST_MAX = 300, HIST_GAP = 20*60e3, HIST_HALF = 30;
const AUTO_GAMES = 3, AUTO_FAM = 1.5, HIST_MIN = 5, SHARE_MIN = 0.25;
const FAM_W = 4, FAM_MANUAL = 0.6; // 最常玩的 +4 分；手动加入、还没记录的按 0.6 算（+2.4）
const hist = (()=>{ const h = store.get(HIST_KEY, null); return h && Array.isArray(h.games) ? h : {games:[]}; })();
let curShot = null;     // 这次截图对应的记录 {g, t, h}：识别完、之后手动改正“我”那格时都更新它
let histBreak = false;  // 点了“清空阵容”：下一张截图算新的一局
let famCache = null, saveFailed = false;
function saveHist(){
  hist.games = hist.games.filter(g=>g.shots.length || g === curShot?.g).slice(-HIST_MAX);
  famCache = null; saveFailed = !store.set(HIST_KEY, hist);
}
/** 新截图识别完后调用：开一条新记录（这时还不知道是谁，等 noteMe 填） */
function histNewShot(newMatch){
  const t = Date.now();
  let g = hist.games[hist.games.length-1];
  const last = g && g.shots.length ? g.shots[g.shots.length-1][0] : 0;
  if(!g || newMatch || histBreak || g.n !== cfg.slots || (last && t - last > HIST_GAP)){
    if(!g || g.shots.length){ g = {n:cfg.slots, shots:[]}; hist.games.push(g); }
    else g.n = cfg.slots;
  }
  histBreak = false;
  curShot = {g, t:Math.max(t,last+1), h:''};
}
/** 把“我”那格现在的英雄写进这次截图的记录（识别有把握、阵亡沿用、或者手动选的才算） */
function noteMe(){
  if(!curShot) return;
  const state = OW.session.state;
  const s = state.me >= 0 ? state.ally[state.me] : null;
  const h = s && H[s.hero] && (s.manual || s.sure || s.kept) ? s.hero : '';
  if(!h && !curShot.h) return;
  const sh = curShot.g.shots, k = sh.findIndex(x=>x[0] === curShot.t);
  if(!h){
    if(k>=0) sh.splice(k,1);
  }else{
    // 只保存英雄编号及当时的结果，避免带入截图、头像或后续版本的评分。
    const ids=team=>team.map(s=>H[s.hero]?s.hero:'');
    const ally=ids(state.ally), enemy=ids(state.enemy);
    const prev=sh[k]?.[2];
    if(prev && prev.me===state.me && String(prev.ally)===String(ally) && String(prev.enemy)===String(enemy)) return;
    const {current,rows,verdict}=OW.recommend.recList();
    const entry=r=>[r.h.id,OW.recommend.scoreText(r.score),r.good.map(p=>p.id),r.bad.map(p=>p.id),r.target?.id || ''];
    const shot=[curShot.t,h,{ally,enemy,me:state.me,source:OW.data.matchupSource(),verdict,results:[current,...rows].map(entry)}];
    if(k>=0) sh[k]=shot;
    else sh.push(shot);
  }
  if(h && cfg.map) curShot.g.map = cfg.map;
  curShot.h = h; saveHist();
}
// 这局后来才认出 / 选了地图：记到这一局上（只给对局记录页显示用，不影响打分）
OW.on('map', ()=>{ if(curShot && curShot.g.shots.length && cfg.map && curShot.g.map !== cfg.map){ curShot.g.map = cfg.map; saveHist(); } });
/** 点了“清空阵容”：这张截图不再记，下一张算新的一局 */
function breakGame(){ curShot = null; histBreak = true; }
/** 一局里每个英雄占的份额 */
function gameShares(shots){
  const dur = {};
  const add = (h, v) => { dur[h] = (dur[h]||0) + v; };
  shots.forEach(x=>add(x[1], 60e3));
  for(let i=0; i+1<shots.length; i++){
    const [t0, a] = shots[i], [t1, b] = shots[i+1], gap = Math.max(0, Math.min(t1 - t0, 10*60e3));
    if(a === b) add(a, gap); else { add(a, gap/2); add(b, gap/2); }
  }
  const tot = Object.values(dur).reduce((s,x)=>s+x, 0);
  for(const h in dur) dur[h] /= tot;
  return dur;
}
/** {n: 记录了几局, fam: 熟练度, games: 用过的局数, auto: 自动进池的英雄, top: 各职业最高熟练度} */
function famStats(){
  if(famCache) return famCache;
  const games = hist.games.filter(g=>g.shots.length), N = games.length;
  const fam = {}, cnt = {}, top = {};
  games.forEach((g,k)=>{
    const w = Math.pow(0.5, (N-1-k)/HIST_HALF), sh = gameShares(g.shots);
    for(const h in sh){ fam[h] = (fam[h]||0) + sh[h]*w; if(sh[h] >= SHARE_MIN) cnt[h] = (cnt[h]||0) + 1; }
  });
  const auto = new Set(N >= HIST_MIN ? Object.keys(fam).filter(h=>H[h] && (cnt[h]||0) >= AUTO_GAMES && fam[h] >= AUTO_FAM) : []);
  auto.forEach(h=>{ const r = H[h].role; top[r] = Math.max(top[r]||0, fam[h]); });
  return famCache = {n:N, fam, games:cnt, auto, top};
}
const manualIn = id => cfg.pool.includes(id);
const excluded = id => cfg.poolNo.includes(id);
const autoIn = id => famStats().auto.has(id);
const inPool = id => !excluded(id) && (manualIn(id) || autoIn(id));
const poolIds = () => D.HEROES.filter(h=>inPool(h.id)).map(h=>h.id);
// 严格模式与池是否为空是两个独立状态；用户明确关掉开关才能恢复全英雄推荐。
const poolOn = () => !!cfg.poolOnly;
/** 熟练度加分：自动进池的按（熟练度 / 同职业最高）开根号 × 4；手动加入的至少 × 0.6；不在池里的 0 */
function famProf(id){
  if(!inPool(id)) return 0;
  const f = famStats(); let p = 0;
  if(f.auto.has(id) && f.top[H[id].role]) p = Math.sqrt(f.fam[id] / f.top[H[id].role]);
  if(manualIn(id)) p = Math.max(p, FAM_MANUAL);
  return p;
}
const famBonus = id => FAM_W * famProf(id);
/** 点一下：在池里 → 移出（自动进来的记为“排除”）；不在池里 → 加入（取消排除；不够自动的记为手动加入） */
function togglePool(id){
  const drop = x => x !== id;
  if(inPool(id)){ cfg.pool = cfg.pool.filter(drop); if(autoIn(id)) cfg.poolNo = cfg.poolNo.concat(id); }
  else{ cfg.poolNo = cfg.poolNo.filter(drop); if(!autoIn(id)) cfg.pool = cfg.pool.concat(id); }
  saveCfg(); emit('pool');
}
/** 清掉手动加入和排除的英雄（游戏记录不动） */
function clearManual(){
  cfg.pool = []; cfg.poolNo = [];
  saveCfg(); emit('pool');
}
/** 删掉全部游戏记录 */
function clearHist(){
  hist.games = []; curShot = null; saveHist();
  saveCfg(); emit('pool');
}
/** 对局记录页用：有记录的局，最新的在前 [{i: 在 hist.games 里的位置, n, map, start, end, shots, shares:[[英雄, 份额]...]}] */
function gameList(){
  return hist.games.map((g,i)=>({g, i})).filter(x=>x.g.shots.length).reverse().map(({g, i})=>{
    const sh = gameShares(g.shots);
    return {i, n:g.n, map:g.map || '', start:g.shots[0][0], end:g.shots[g.shots.length-1][0], shots:g.shots.length,
      shares: Object.keys(sh).sort((a,b)=>sh[b]-sh[a]).map(h=>[h, sh[h]])};
  });
}
/** 删掉一局（i = gameList 里的 i） */
function deleteGame(i){
  const g = hist.games[i]; if(!g) return false;
  hist.games.splice(i, 1);
  if(curShot && curShot.g === g) curShot = null;
  saveHist();
  saveCfg(); emit('pool');
  return true;
}

OW.history = {
  get saveFailed(){return saveFailed;},
  HIST_KEY, HIST_MAX, HIST_GAP, HIST_HALF, AUTO_GAMES, AUTO_FAM, HIST_MIN, SHARE_MIN, FAM_W, FAM_MANUAL,
  hist, saveHist, histNewShot, noteMe, breakGame, gameShares, famStats,
  manualIn, excluded, autoIn, inPool, poolIds, poolOn, famProf, famBonus, togglePool, clearManual, clearHist, gameList, deleteGame,
};
})();
