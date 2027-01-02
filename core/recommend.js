// 综合对位分由对位击杀、同场死亡净优势、可用的韩服分段对阵胜率净差与已确认机制纠偏合并而成，单位为百分点。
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

const MIN_GAIN = 2, STRONG_GAIN = 4, TARGET_GAIN = 6, EVEN_BAND = 0.5;
const OPEN_MAP_MIN = 1, OPEN_SEC = 15, OPEN_VERSION_MIN = 51.5;
const OPEN_SYN_W = 0.4, OPEN_TIER_W = 0.25, OPEN_DUO_W = 0.5, FIT_W = 1.5;

// 刚开局（对面还没定）：比赛时间 ≤15 秒，或时间未知且明确全问号 / 无截图手动选图或队友。识别失败不等于开局。
function openingInfo(){
  if(!cfg.openOn) return null;
  const s=st8();
  const nEnemy=s.enemy.filter(slot=>H[slot.hero]).length;
  const nAlly=s.ally.filter((slot,i)=>i!==s.me && H[slot.hero]).length;
  const sec=Number.isFinite(s.clock) ? s.clock : null;
  if(nEnemy || !(nAlly || curMap() || s.enemy.every(slot=>slot.unknown))) return null;
  if(sec!=null) return sec<=OPEN_SEC ? {why:'clock',sec} : null;
  if(s.enemy.some(slot=>slot.thumbUrl) && !s.enemy.every(slot=>slot.unknown)) return null;
  return {why:'noenemy',sec};
}
function openingText(op){
  if(!op) return '';
  const t=op.sec!=null ? `${Math.floor(op.sec/60)}:${String(op.sec%60).padStart(2,'0')}` : '';
  return op.why==='clock' ? `刚开局（${t}），对面还会换人` : '对面还没选人';
}
function styleFit(a,b){ let s=0; for(let i=0;i<3;i++) s+=a[i]*b[i]; return (s-1/3)*1.5; }
function openingEval(h,mates,ctx){
  const mapSource=ctx.useMap ? D.mapBonusDetail(h.id) : null;
  const mb=mapSource?.value ?? 0;
  const confirmed=ctx.useMap && mb>=OPEN_MAP_MIN && !!OW.review?.mapConfirmed?.(curMap().id,h.id);
  const st=ctx.useTier && (!D.is6() || D.statMode(h.id)==='6v6') ? D.heroStat(h.id) : null;
  const tb=st ? st.wr-50 : 0;
  const syn=[]; let sy=0;
  if(ctx.useSyn) for(const a of mates){ const v=D.S(h.id,a); if(v!=null){ sy+=v; syn.push([a,v]); } }
  let db=0, dn=0;
  if(ctx.useDuo) for(const a of mates){ const v=D.duo(h.id,a); if(v!=null){ db+=v; dn++; } }
  if(dn) db/=dn;
  const ah=ctx.aStyle && ctx.aStyle.main>=0 ? D.heroStyle(h.id) : null;
  const af=ah ? styleFit(ah,ctx.aStyle.v) : 0;
  const fb=ctx.useFam ? Hs.famBonus(h.id) : 0;
  const rawOther=sy*OPEN_SYN_W + tb*OPEN_TIER_W + db*OPEN_DUO_W + af*FIT_W + fb;
  const versionOther=sy*OPEN_SYN_W + mb*D.MAP_W + db*OPEN_DUO_W + af*FIT_W + fb;
  const versionStrong=Number.isFinite(st?.wr) && st.wr>=OPEN_VERSION_MIN;
  return {h,mb,confirmed,mapSource,st,tb,syn,sy,duo:duoTag(h,ctx.partner),db,af,am:ah?ctx.aStyle.main:-1,
    rawOther,versionOther,versionStrong,matchups:[],bad:[],good:[],missing:[],mechanics:[],score:null,note:'',openingTag:''};
}
function openingNote(r,mode,statLabel){
  const parts=[];
  if(mode==='map'){
    parts.push('本图胜率 '+scoreText(r.mb)+' 个百分点'+(r.mapSource?.ranked?'（分段位）':''));
  }else if(mode==='version' && r.st){
    parts.push('整体胜率 '+r.st.wr.toFixed(1)+'% · '+statLabel+'（非克制）');
  }
  const mates=r.syn.filter(p=>p[1]>=0.8).sort((a,b)=>b[1]-a[1]).slice(0,2).map(p=>H[p[0]].cn);
  if(mates.length) parts.push('搭 '+mates.join('、'));
  if(r.af>=0.3 && r.am>=0) parts.push('合队友 '+D.STYLE_SHORT[r.am]);
  return parts.join(' · ');
}
function openingResult(s,mine,role,{full,partner,hint,lock},opening){
  const mates=s.ally.filter((slot,i)=>i!==s.me && H[slot.hero]).map(slot=>slot.hero);
  const ctx={
    useMap:D.mapActive(),
    useSyn:cfg.synOn && D.hasSyn(),
    useTier:cfg.tierOn!==false && D.hasStats(),
    useFam:cfg.famOn!==false,
    useDuo:D.is6() && cfg.synOn,
    aStyle:cfg.styleOn!==false ? D.teamStyle(mates) : null,
    partner,
  };
  const options=candidates(lock||role,full).map(h=>openingEval(h,mates,ctx));
  const current=mine ? openingEval(H[mine],mates,ctx) : null;
  const mapRows=ctx.useMap ? options.filter(r=>r.confirmed || r.mb>=2) : [];
  const versionRows=options.filter(r=>r.versionStrong);
  const mode=mapRows.length ? 'map' : versionRows.length ? 'version' : 'none';
  const statLabel=D.is6() ? '6v6' : D.rankActive() ? D.rankText() : '5v5 全段位';
  const apply=r=>{
    if(mode==='map'){
      r.mapOpening=r.confirmed || r.mb>=2;
      r.versionOpening=false;
      r.score=r.mb*D.MAP_W + 0.1*r.rawOther/(3+Math.abs(r.rawOther));
      r.openingTag=r.confirmed ? '双重支持' : r.mapOpening ? '本图强势' : '';
      r.note=openingNote(r,mode,statLabel);
    }else if(mode==='version'){
      r.mapOpening=false;
      r.versionOpening=r.versionStrong;
      r.score=r.st ? r.tb*OPEN_TIER_W + 0.1*r.versionOther/(3+Math.abs(r.versionOther)) : null;
      r.openingTag=r.versionStrong ? '版本强势' : '';
      r.note=openingNote(r,mode,statLabel);
    }else{
      r.mapOpening=false; r.versionOpening=false; r.score=null; r.openingTag=''; r.note='';
    }
  };
  for(const r of options) apply(r);
  if(current) apply(current);
  const rows=mode==='map'
    ? mapRows.sort((a,b)=>Number(b.confirmed)-Number(a.confirmed) || b.score-a.score).slice(0,3)
    : mode==='version'
      ? versionRows.sort((a,b)=>b.score-a.score).slice(0,3)
      : [];
  let verdict='', level='';
  if(!options.length){
    verdict=cfg.poolOnly ? '英雄池里没有可选英雄' : '没有可选英雄';
  }else if(mode==='map'){
    if(!current) verdict='开局推荐 · '+curMap().cn+' · 选人参考';
    else if(current.mapOpening && (!rows.length || (current.confirmed && !rows[0].confirmed) || (rows[0].confirmed===current.confirmed && rows[0].mb<=current.mb+0.5))){
      level='stay'; verdict='开局继续使用 · 本图表现不错';
    }else{
      level='consider'; verdict=current.mapOpening ? '开局参考 · 本图有更强势选择' : '开局参考 · 对面未定，可考虑本图强势选择';
    }
  }else if(mode==='version'){
    if(!current) verdict=(ctx.useMap?curMap().cn+' 暂无突出本图候选，':'')+'改看版本强势（整体胜率 ≥51.5%）';
    else if(!current.st){ level='stay'; verdict='版本强势参考 · 当前英雄缺同模式强度数据'; }
    else if(rows.length && rows[0].st.wr>current.st.wr+0.5){ level='consider'; verdict='开局参考 · 可考虑版本强势选择（非克制）'; }
    else { level='stay'; verdict='开局继续使用 · 当前版本表现不错'; }
  }else{
    level=current ? 'stay' : '';
    verdict='开局参考 · 暂无突出地图或版本强势候选';
  }
  const roleSource=!mine && prePickRole() ? (s.roleOverride && s.roleOverride!=='all' ? 'manual' : 'board') : '';
  return {mine,enemies:[],current,role,hint,rows,verdict,level,warning:'',pairs:[],
    opening:{...opening,mode,mapOpening:mode==='map',statLabel,mapName:curMap()?.cn||'',text:openingText(opening),roleSource}};
}

function pairDetail(a,id){
  const wrEdge=D.wrEdge(a,id);
  return {id,value:D.M(a,id),wr:wrEdge==null ? null : D.matchup(a,id),wrEdge,
    duel:D.duelEdge(a,id),mineDuel:D.relativeDuel(a,id),team:D.teamEdge(a,id),mineTeam:D.teamStats(a,id),
    mech:D.mechanicalEvidence(a,id),mechAdj:D.mechAdjust(a,id)};
}
function evaluate(h, enemies){
  // 镜像没有对阵数据。
  const pairs=enemies.filter(id=>id!==h.id).map(id=>pairDetail(h.id,id));
  const matchups=pairs.filter(p=>Number.isFinite(p.value)).sort((a,b)=>a.value-b.value);
  const missing=pairs.filter(p=>!Number.isFinite(p.value)).map(p=>p.id);
  const score=matchups.length
    ? matchups.reduce((sum,p)=>sum+p.value,0)/matchups.length : null;
  const bad=matchups.filter(p=>p.value<-EVEN_BAND-1e-9);
  const good=matchups.filter(p=>p.value>EVEN_BAND+1e-9).reverse();
  const mechanics=matchups.filter(p=>p.mech && !p.mech.stale)
    .sort((a,b)=>Number(!!a.mech.derived)-Number(!!b.mech.derived) || Math.abs(b.mechAdj)-Math.abs(a.mechAdj) || Math.abs(b.mech.value)-Math.abs(a.mech.value));
  return {h,score,missing,matchups,bad,good,mechanics};
}

// 只替换第三格，不改变综合前两名或留换判断。单项同分时优先平均分高的。
function addTargetPick(rows,ranked,current){
  if(rows.length<2) return;
  const covered=new Set(rows.slice(0,2).flatMap(r=>r.good.map(p=>p.id)));
  let best=null;
  for(const r of ranked.slice(2)){
    if(current && r.score<current.score-1e-9) continue;
    for(const p of r.good){
      if(covered.has(p.id) || p.value<TARGET_GAIN-1e-9) continue;
      if(!best || p.value>best.target.value+1e-9) best={...r,target:p};
    }
  }
  if(best) rows[2]=best;
}

function activeRole(){
  if(D.is6() && st8().roleOverride!=null) return st8().roleOverride;
  return H[myHero()]?.role || prePickRole() || cfg.role;
}

// 6v6 排除自己后再判断是否能选重装。全部职责保留唯一重装/支援，指定跨职时说明换后缺口。
const TANK_LIMIT='我方已有 2 名重装，6v6 最多选择 2 名重装';
function formation(role){
  if(!D.is6()) return {};
  const s=st8(), mine=H[myHero()];
  const allies=s.ally.map(slot=>H[slot.hero]);
  const tanks=allies.filter((h,i)=>i!==s.me && h?.role==='tank');
  const supports=allies.filter(h=>h?.role==='support').length;
  const cross=mine && role!==mine.role;
  let hint='';
  if(allies.filter(Boolean).length>=4){
    if(!allies.some(h=>h?.role==='tank')) hint='我方目前没有重装';
    else if(supports<=1) hint='我方目前仅 '+supports+' 名支援';
  }
  if(hint || cross) hint=(hint ? hint+'，' : '')+(cross ? '跨职责换人请留意队形' : '换人请留意队形');
  const sole=mine?.role==='tank' && !tanks.length ? '重装' :
    mine?.role==='support' && supports===1 ? '支援' : '';
  const lock=cross && sole && role==='all' ? mine.role : '';
  let gap=false,roleWarning='';
  if(cross && !(role==='tank' && tanks.length>=2)){
    const known=allies.every(Boolean) ? '' : '按已识别阵容，';
    if(lock) roleWarning=known+'跨职责会失去唯一'+sole+'，全部职责仅列同职责';
    else if(sole){
      gap=true;
      roleWarning=known+'跨职责换人后将没有'+sole+'，请先协调补位';
    }else if(role!=='all' && mine.role==='support' && supports===2){
      roleWarning=known+'跨职责换人后仅剩 1 名支援';
    }
  }
  return {full:tanks.length>=2,partner:tanks.length===1?tanks[0]:null,hint:roleWarning || hint,lock,gap,roleWarning};
}
function duoTag(h,partner){
  if(!partner || h.role!=='tank') return null;
  const v=D.duo(h.id,partner.id);
  if(v>=1.5) return {text:'与 '+partner.cn+' 很搭',good:true};
  if(v<=-0.5) return {text:'与 '+partner.cn+' 节奏偏冲突',good:false};
  return null;
}
function candidates(role,full){
  const taken=new Set(st8().ally.map(slot=>slot.hero));
  return HEROES.filter(h=>!taken.has(h.id) && (role==='all'||h.role===role)
    && !(full && h.role==='tank') && (!cfg.poolOnly || Hs.inPool(h.id)));
}

function counterList(id){
  if(!H[id]) return {rows:[],message:'数据不足'};
  const role=activeRole(), {full,partner,lock,roleWarning}=formation(role);
  if(full && role==='tank') return {rows:[],message:TANK_LIMIT};
  if(cfg.poolOnly && !Hs.poolIds().length) return {rows:[],message:'英雄池为空，请先在主界面添加会玩的英雄'};
  const cands=candidates(lock||role,full).filter(h=>h.id!==id);
  if(!cands.length) return {rows:[],message:'没有可选英雄'};
  const pairs=cands.map(h=>({h,p:pairDetail(h.id,id)}));
  const rows=pairs.filter(x=>Number.isFinite(x.p.value) && x.p.value>EVEN_BAND+1e-9)
    .sort((a,b)=>b.p.value-a.p.value).slice(0,5);
  for(const row of rows) row.duo=duoTag(row.h,partner);
  const missing=pairs.filter(x=>!Number.isFinite(x.p.value));
  const message=missing.length===pairs.length ? '数据不足' :
    missing.length ? '部分英雄数据不足' :
    !rows.length ? '当前可选英雄中没有综合占优的英雄' : '';
  return {rows,message:[roleWarning,message].filter(Boolean).join(' · ')};
}
const countersFor=id=>counterList(id).rows;

const namesOf=ids=>ids.map(id=>H[id].cn).join('、');
const missingText=ids=>ids.length?'数据不足 · '+namesOf(ids):'';
function explain(r,current){
  const notes=[];
  if(r.target) notes.push('仅针对 '+H[r.target.id].cn);
  if(!r.good.length && (current?r.score>current.score:r.score>0))
    notes.push('综合对位分更高');
  const avoided=current?.bad.filter(p=>!r.missing.includes(p.id) && !r.bad.some(q=>q.id===p.id)) || [];
  if(avoided.length) notes.push('较好应对 '+namesOf(avoided.map(p=>p.id)));
  return notes.join(' · ');
}

function recList(){
  const s=st8(), mine=myHero();
  const enemies=s.enemy.map(slot=>slot.hero).filter(id=>H[id]);
  const role=activeRole();
  const form=formation(role);
  const {full,partner,hint,lock,gap}=form;
  const opening=openingInfo();
  const current=mine ? evaluate(H[mine], enemies) : null;
  const result={mine, enemies, current, role, hint, rows:[], verdict:'', level:''};
  let options=[];
  if(full && role==='tank') result.verdict=TANK_LIMIT;
  else if(cfg.poolOnly && !Hs.poolIds().length) result.verdict='英雄池为空，请先在主界面添加会玩的英雄';
  else if(opening) return openingResult(s,mine,role,form,opening);
  else if(!enemies.length) result.verdict='请截图或手动选择敌方英雄';
  else {
    options=candidates(lock||role,full).map(h=>evaluate(h,enemies));
    if(current && current.score===null) result.verdict='对位数据不足，暂不建议换人';
    else {
      const ranked=options.filter(r=>r.score!==null).sort((a,b)=>b.score-a.score);
      result.rows=ranked.filter(r=>!current || r.score-current.score>=MIN_GAIN-1e-9).slice(0,3);
      addTargetPick(result.rows,ranked,current);
      for(const row of result.rows){
        row.note=explain(row,current);
        row.duo=duoTag(row.h,partner);
      }
      if(!options.length) result.verdict=cfg.poolOnly?'英雄池里没有可选英雄':'没有可选英雄';
      else if(!ranked.length) result.verdict='对位数据不足';
      else if(!current) result.verdict='选人参考 · 标记「我」后可判断是否换人';
      else if(!result.rows.length){
        result.level='stay';
        result.verdict='继续使用，没找到明显更好的选择';
      }else{
        const gain=result.rows[0].score-current.score;
        const swap=!current.missing.length && !result.rows[0].missing.length && current.score<=1e-9 && gain>=STRONG_GAIN-1e-9;
        result.level=swap?'go':'consider';
        result.verdict=swap?'建议换人':current.score>0?'可以考虑换人，当前已有优势':'可以考虑换人';
      }
      if(gap && ranked.length && current?.score!=null){
        result.level='stay';
        result.verdict='仅供跨职责查看，补位前建议保留';
        if(!result.rows.length) result.preview=ranked[0];
      }
      OW.practice.advise(result,ranked,s.ally.map(slot=>slot.hero),gap);
      if(result.special && result.level==='stay') result.verdict='可以继续使用，受压时再考虑专项备选';
    }
  }
  const gaps=new Set(result.current?.missing);
  if(!result.rows.length && options.every(r=>r.score===null)){
    for(const r of options) for(const id of r.missing) gaps.add(id);
  }
  result.warning=missingText([...gaps]);
  result.pairs=[...(result.current?.matchups || []), ...result.rows.flatMap(r=>r.matchups), ...(result.special?.matchups || result.preview?.matchups || [])];
  return result;
}

function rateText(value){
  if(!Number.isFinite(value)) return '数据不足';
  const rate=(50+value).toFixed(1);
  if(rate==='50.0' && value!==0) return value>0 ? '>50.0%' : '<50.0%';
  return rate+'%';
}
function scoreText(value){
  if(!Number.isFinite(value)) return '数据不足';
  const s=value.toFixed(1);
  if(s==='0.0' || s==='-0.0') return '0.0';
  return (value>0?'+':'')+s;
}
function mechBrief(p){
  const m=p.mech; if(!m || m.stale) return '';
  const tag=m.tag || (m.direction===0 ? (m.kind==='互克提示'?'互克':m.kind==='版本提醒'?'版本提醒':'提醒') : m.direction>0 ? m.kind : '劣势');
  const adj=p.mechAdj ? ' '+(p.mechAdj>0?'+':'')+p.mechAdj.toFixed(1) : '';
  const short=m.reason.split(/[；。]/)[0];
  return `${tag} · 对${H[p.id].cn}${adj}：${short}`;
}
function deskSummary(){
  const {current, enemies, rows, verdict, level, warning, hint, pairs, special, preview, mapHint, opening}=recList();
  const labels=list=>list.map(p=>H[p.id].cn+' '+scoreText(p.value)).join('、') || '暂无';
  const fmtOp=r=>opening.mode==='map' ? scoreText(r.mb) : (r.st ? r.st.wr.toFixed(1)+'%' : '暂无数据');
  const lines=[];
  if(opening && current){
    lines.push(current.h.cn+' · '+(opening.mode==='map' ? '本图 '+scoreText(current.mb) : current.st ? '整体胜率 '+current.st.wr.toFixed(1)+'%' : '暂无同模式数据'));
  }else if(current && enemies.length){
    lines.push(current.h.cn+' · 综合对位 '+scoreText(current.score));
    if(current.matchups.length) lines.push('难打：'+labels(current.bad),'好打：'+labels(current.good));
  }
  if(warning) lines.push(warning);
  lines.push(verdict);
  if(hint) lines.push(hint);
  const tips=(current?.mechanics||[]).filter(p=>!p.mech.derived).slice(0,2).map(mechBrief).filter(Boolean);
  const extra=special || preview;
  const option=extra ? {
    label:special?'专项备选':'手选参考',name:extra.h.cn,score:scoreText(extra.score),
    reason:special?.reason || missingText(extra.missing)
  } : null;
  const picks=opening
    ? rows.map(r=>({name:r.h.cn,duo:r.duo,note:[r.openingTag,r.note].filter(Boolean).join(' · '),openingTag:r.openingTag,missing:'',target:'',score:fmtOp(r),good:'暂无',bad:'暂无',tip:''}))
    : rows.map(r=>({
        name:r.h.cn,duo:r.duo,note:[r.practice,r.caution,r.note].filter(Boolean).join(' · '),missing:missingText(r.missing),target:r.target?H[r.target.id].cn:'',
        score:scoreText(r.score),good:labels(r.good),bad:labels(r.bad),
        tip:(r.mechanics||[]).filter(p=>!p.mech.derived).slice(0,1).map(mechBrief)[0] || ''
      }));
  const hero=opening && current ? current.h.cn+' '+fmtOp(current)
    : current && enemies.length ? current.h.cn+' '+scoreText(current.score) : '';
  const counters=st8().enemy.map(({hero:id})=>{
    if(!H[id]) return null;
    const list=counterList(id);
    return {enemy:H[id].cn,message:list.message,rows:list.rows.map(({h,p,duo})=>({
      name:h.cn, duo, team:p.team==null?'—':scoreText(p.team), score:scoreText(p.value), wr:p.wr!=null?p.wr.toFixed(1)+'%':''
    }))};
  });
  return {mode:cfg.slots,map:curMap()?.cn,source:opening?opening.text:D.matchupSource(pairs),hint,option,mapHint,enemies,lines,tips,picks,level,verdict,hero,warning,counters,
    opening:opening?{mode:opening.mode,mapOpening:opening.mapOpening,why:opening.why,sec:opening.sec,text:opening.text,statLabel:opening.statLabel}:null};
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

OW.recommend={evaluate,counterList,countersFor,missingText,myHero,prePickRole,recList,deskSummary,rateText,scoreText,perkPlan,TIER_CN,EVEN_BAND,
  OPEN_SEC,OPEN_MAP_MIN,OPEN_VERSION_MIN,FIT_W,openingInfo,openingText,styleFit};
})();
