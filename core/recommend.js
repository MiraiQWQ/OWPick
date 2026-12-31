// Counterwatch 对位分，正数代表我方占优。
'use strict';
(function(){
const OW = window.OW;
const {cfg, ROLE_ORDER} = OW.util;
const D = OW.data, H = D.H, HEROES = D.HEROES, Hs = OW.history;
const {curMap, ARCH_CN, MODE_CN} = D;
const st8 = () => OW.session.state;
const myHero = () => { const state = st8(); return state.me >= 0 && H[state.ally[state.me]?.hero] ? state.ally[state.me].hero : ''; };
// 未选英雄：只接受本张记分板、完整职责图标和自己高亮行。6v6 不锁职责。
function prePickRole(){
  const s=st8();
  if(D.is6() || myHero()) return '';
  // 手动纠正当前截图；全部表示退出个人职责筛选。
  if(s.roleOverride!==null && s.roleOverride!==undefined) return ROLE_ORDER.includes(s.roleOverride) ? s.roleOverride : '';
  if(s.me<0 || !s.boardRoles?.length) return '';
  return ROLE_ORDER.includes(s.boardRoles[s.me]) ? s.boardRoles[s.me] : '';
}

const DUEL_MARGIN = 5, COUNTER = 3, MIN_GAIN = 2, STRONG_GAIN = 4;

function evaluate(h, enemies){
  const pairs = enemies.map(id=>({id, value:id===h.id ? 0 : D.M(h.id,id)}));
  const known = pairs.filter(p=>Number.isFinite(p.value)).sort((a,b)=>a.value-b.value);
  const missing=pairs.filter(p=>!Number.isFinite(p.value)).map(p=>p.id);
  const score = known.length && missing.length<=1
    ? known.reduce((sum,p)=>sum+Math.round(p.value*10),0)/(10*known.length) : null;
  const matchups=known.map(p=>({...p, mine:D.relativeDuel(h.id,p.id), enemy:D.relativeDuel(p.id,h.id)}));
  const direct=(side,sign)=>matchups.filter(p=>p[side]?.delta>=DUEL_MARGIN-1e-9 && sign*p.value>=COUNTER)
    .sort((a,b)=>b[side].delta-a[side].delta || sign*(b.value-a.value));
  return {h,score,missing,matchups,bad:direct('enemy',-1),good:direct('mine',1)};
}

// 只替换第三格，不改变综合前两名或留换判断。单项同分时优先平均分高的。
function addTargetPick(rows,ranked,current){
  if(rows.length<2) return;
  const covered=new Set(rows.slice(0,2).flatMap(r=>r.good.map(p=>p.id)));
  let best=null;
  for(const r of ranked.slice(2)){
    if(current && r.score<current.score) continue;
    for(const p of r.good){
      if(covered.has(p.id) || p.value<2*COUNTER || p.mine.delta<2*DUEL_MARGIN-1e-9) continue;
      if(!best || p.value>best.target.value) best={...r,target:p};
    }
  }
  if(best) rows[2]=best;
}

function activeRole(){
  return H[myHero()]?.role || prePickRole() || cfg.role;
}

function candidates(role){
  const taken=new Set(st8().ally.map(slot=>slot.hero));
  return HEROES.filter(h=>!taken.has(h.id) && (role==='all'||h.role===role)
    && (!cfg.poolOnly || Hs.inPool(h.id)));
}

function countersFor(id){
  const role=activeRole();
  if(!H[id]) return [];
  return candidates(role).map(h=>({h,p:evaluate(h,[id]).good[0]})).filter(x=>x.p)
    .sort((a,b)=>b.p.mine.delta-a.p.mine.delta || b.p.value-a.p.value).slice(0,5);
}

const namesOf=ids=>ids.map(id=>H[id].cn).join('、');
const missingText=ids=>ids.length?'缺对 '+namesOf(ids)+' 数据':'';
function explain(r,current){
  const notes=[];
  if(r.target) notes.push('仅针对 '+H[r.target.id].cn);
  if(!r.good.length && (current?r.score>current.score:r.score>0))
    notes.push('暂无单一硬克，但对敌方整体更占优');
  const avoided=current?.bad.filter(p=>!r.missing.includes(p.id) && !r.bad.some(q=>q.id===p.id)) || [];
  if(avoided.length) notes.push('可避开 '+namesOf(avoided.map(p=>p.id))+' 的克制');
  return notes.join(' · ');
}

function recList(){
  const s=st8(), mine=myHero();
  const enemies=s.enemy.map(slot=>slot.hero).filter(id=>H[id]);
  const current=mine ? evaluate(H[mine], enemies) : null;
  const role=activeRole();
  const result={mine, enemies, current, role, rows:[], verdict:'', level:''};
  const options=enemies.length ? candidates(role).map(h=>evaluate(h,enemies)) : [];
  if(cfg.poolOnly && !Hs.poolIds().length) result.verdict='英雄池为空，请先在主界面添加会玩的英雄';
  else if(!enemies.length) result.verdict='请截图或手动选择敌方英雄';
  else if(current && current.score===null) result.verdict='对位数据不足，暂不建议换人';
  else {
    const ranked=options.filter(r=>r.score!==null).sort((a,b)=>b.score-a.score);
    result.rows=ranked.filter(r=>!current || r.score-current.score>=MIN_GAIN-1e-9).slice(0,3);
    addTargetPick(result.rows,ranked,current);
    for(const row of result.rows) row.note=explain(row,current);
    if(!options.length) result.verdict=cfg.poolOnly?'英雄池里没有可选英雄':'没有可选英雄';
    else if(!ranked.length) result.verdict='对位数据不足';
    else if(!current) result.verdict='选人参考 · 标记「我」后可判断是否换人';
    else if(!result.rows.length){
      result.level='stay';
      result.verdict='继续使用，没找到明显更好的选择';
    }else{
      const gain=result.rows[0].score-current.score;
      const swap=!current.missing.length && !result.rows[0].missing.length && current.score<=0 && gain>=STRONG_GAIN-1e-9;
      result.level=swap?'go':'consider';
      result.verdict=swap?'建议换人':current.score>0?'可以考虑换人，当前已有优势':'可以考虑换人';
    }
  }
  const gaps=new Set(current?.missing);
  if(!result.rows.length && options.every(r=>r.score===null)){
    for(const r of options) for(const id of r.missing) gaps.add(id);
  }
  result.warning=missingText([...gaps]);
  return result;
}

const signed=n=>n===null?'暂无数据':(n>0?'+':'')+n.toFixed(1);
function deskSummary(){
  const {current, enemies, rows, verdict, level, warning}=recList();
  const names=(list,side)=>list.map(p=>H[p.id].cn+' '+p[side].share+'%').join('、')||'暂无明确克制';
  const lines=[];
  if(current && enemies.length){
    lines.push(current.h.cn+' · 平均 '+signed(current.score),
      '谁克我（对方互杀占比）：'+names(current.bad,'enemy'),'我克谁（我的互杀占比）：'+names(current.good,'mine'));
  }
  if(warning) lines.push(warning);
  lines.push(verdict);
  const labels=list=>list.map(p=>H[p.id].cn).join('、') || '暂无';
  const picks=rows.map(r=>({name:r.h.cn,note:r.note,missing:missingText(r.missing),target:r.target?H[r.target.id].cn:'',score:signed(r.score),good:labels(r.good),bad:labels(r.bad)}));
  const hero=current && enemies.length ? current.h.cn+' '+signed(current.score) : '';
  // 保留未识别的空位，游戏内数字键对应记分板行号。
  const counters=st8().enemy.map(({hero:id})=>H[id] ? {
    enemy:H[id].cn,
    rows:countersFor(id).map(({h,p})=>({name:h.cn,score:signed(p.value),delta:p.mine.delta.toFixed(1)}))
  } : null);
  return {mode:cfg.slots,map:curMap()?.cn,enemies,lines,picks,level,verdict,hero,warning,counters};
}

const PERK_RULES = window.OWPICK_PERKS || {};
const PERK_TRAITS = window.OWPICK_PERK_TRAITS || {};
const ARCH_KEYS = ['map_poke', 'map_brawl', 'map_dive'];
const PERK_CLOSE = 0.15;   // 同一级两个威能分差小于这个就算「均可」
function hasTrait(t, id){
  const T = PERK_TRAITS[t], h = H[id];
  return !!(T && h && (T.role ? h.role===T.role : (T.heroes||[]).includes(id)));
}
/** 条件 key 在当前局面下的值（敌我按人数，地图按 0 / ±1）和说明 */
function perkCond(key, ctx){
  const ally = key.startsWith('ally_'), t = ally ? key.slice(5) : key;
  if(PERK_TRAITS[t]){
    const hs = [...new Set(ally ? ctx.allies : ctx.enemies)].filter(id=>hasTrait(t, id));
    return [hs.length, hs.length ? `${ally?'我方':'对面'}${PERK_TRAITS[t].cn}：${hs.map(id=>H[id].cn).join('、')}` : ''];
  }
  const m = ctx.map; if(!m) return [0, ''];
  const ai = ARCH_KEYS.indexOf(key);
  if(ai >= 0){
    const v = (m.arch||[])[ai], d = v==null ? 0 : v >= 50.6 ? 1 : v <= 49.4 ? -1 : 0;
    return [d, d ? `${m.cn}${ARCH_CN[ai]}${d>0?'偏强':'偏弱'}` : ''];
  }
  return key===m.mode ? [1, `${MODE_CN[key]||key}图`] : [0, ''];
}
/** 每一级（小 / 大威能）各算一遍：[{tier, ps:[...], best, close}]；没有威能数据返回 null */
function perkPlan(id){
  const pk = D.heroPerks(id); if(!pk || !pk.length) return null;
  const state = st8();
  const rules = PERK_RULES[id] || {};
  const ctx = {
    enemies: state.enemy.map(s=>s.hero).filter(x=>H[x]),
    allies: state.ally.map(s=>s.hero).filter(x=>H[x] && x!==id),
    map: curMap(),
  };
  return ['minor', 'major'].map(tier=>{
    const ps = pk.filter(p=>p[0]===tier).map(p=>{
      const r = rules[p[1]], why = [];
      let score = r ? r[0] : null;
      if(r) for(const [k, w] of Object.entries(r[1]||{})){
        const [v, txt] = perkCond(k, ctx);
        if(v){ score += v*w; if(v*w > 0) why.push([v*w, txt]); }
      }
      return {en:p[1], cn:p[2], desc:p[3], icon:p[4], note:r ? r[2] : '', score, why:why.sort((a,b)=>b[0]-a[0]).map(x=>x[1])};
    });
    const sc = ps.filter(p=>p.score!=null);
    if(sc.length < 2) return {tier, ps, best:null, close:true};
    const best = sc.reduce((a,b)=>b.score > a.score ? b : a);
    const close = sc.every(p=>p===best || best.score - p.score < PERK_CLOSE);
    return {tier, ps, best, close};
  });
}
const TIER_CN = {minor:'2 级 · 小威能', major:'3 级 · 大威能'};

OW.recommend={DUEL_MARGIN,COUNTER,evaluate,countersFor,missingText,myHero,prePickRole,recList,deskSummary,signed,perkPlan,TIER_CN};
})();
