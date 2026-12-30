/* OWPick 共用界面 · 把核心算出来的结果画成 HTML（推荐、换人建议、这局形势、逐个应对、阵容格子、提示条）。
   网页版和桌面版主界面都用；页面只负责布局和把这些放进自己的容器里 */
'use strict';
(function(){
const OW = window.OW;
const {esc, cfg, fmt, ROLE_CN} = OW.util;
const D = OW.data, H = D.H, R = OW.recommend, Hs = OW.history, Ss = OW.session, V = OW.vision;
const $ = s => document.querySelector(s);
const ui = OW.ui = OW.ui || {};

/* ---------- 提示条 ---------- */
let toastEl = null, toastTimer = 0;
function toast(msg, more){
  if(!toastEl){ toastEl = document.createElement('div'); toastEl.id = 'owToast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
  const t = toastEl;
  if(more && t.classList.contains('show') && t.textContent) msg = t.textContent + '；' + msg;
  t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>t.classList.remove('show'), Math.max(2600, msg.length*110));
  return msg;
}

/* ---------- 小部件 ---------- */
function chip(id, cls, val, unit='', tip=''){
  const h = H[id]; if(!h) return '';
  const v = val!=null ? ` ${val>0?'+':''}${val.toFixed(1)}${unit}` : '';
  return `<span class="chip ${cls||''}" data-hero="${id}" title="${esc(tip || ('查看 ' + h.cn + ' 简介'))}"><span class="dot" style="background:var(--${h.role})"></span>${esc(h.cn)}${v}</span>`;
}
/** 梯队小标签：S / A / B …，悬停看胜率和出场率 */
function tierTag(id){
  const st = D.heroStat(id); if(!st || !st.t) return '';
  return `<span class="tag tier t-${st.t}" title="${esc(D.statMode(id))} 胜率 ${st.wr.toFixed(1)}%${st.pr!=null?` · 出场率 ${st.pr}%`:''} · ${esc(D.statSrc())}">${st.t}</span>`;
}
/** 推荐里英雄名后面的小标签：常玩 N 局 / 英雄池 */
function poolTag(id, fb){
  if(!Hs.inPool(id)) return '';
  const n = Hs.famStats().games[id] || 0;
  const title = (n ? `截图里记下你用过 ${n} 局` : '你手动加进英雄池的') + (fb ? `，熟练度加分 ${fmt(fb)}` : '');
  return `<span class="tag pool" title="${title}">★ ${n ? '常玩 ' + n + ' 局' : '英雄池'}</span>`;
}
function recentTag(id){
  const ps = D.modePatches(id).filter(p=>p.k==='balance' && D.daysAgo(p.d) <= D.RECENT_DAYS);
  if(!ps.length) return '';
  const d = ps.reduce((s,p)=>s+D.patchDir(p), 0);
  const [cls, txt] = d>0 ? ['up','近期加强'] : d<0 ? ['down','近期削弱'] : ['','近期调整'];
  return `<span class="tag patch ${cls}" title="${ps[0].d} 平衡性改动，点名字看详情">${txt}</span>`;
}
/** 推荐列表里的一行简要：小 / 大威能各选哪个 */
function perkLine(id){
  const plan = R.perkPlan(id); if(!plan || !plan.some(t=>t.best)) return '';
  return `<div class="perkline small" data-hero="${id}" title="点开看威能说明和理由"><span class="muted">威能</span>`
    + plan.map(t=>`<span class="pk">${t.tier==='minor'?'小':'大'}：${!t.best ? '—' : t.close ? '<span class="muted">均可</span>' : `<b>${esc(t.best.cn)}</b>`}</span>`).join('') + '</div>';
}
/** 统计证据提示：保留上游原值及样本；原始击杀占比只提供方向参考。 */
function counterTip(e){
  if(!e) return '';
  return '原始统计指数 '+fmt(e.raw)+'，统计贡献 '+fmt(e.score)+'（非胜率）'
    + ' · '+e.mode
    + (D.rankActive() ? ' · '+D.rankAdjustmentText() : '')
    + (e.duel==null?'':' · 我方英雄占互相击杀 '+e.duel+'%')
    + (e.peer==null?'':' · 同职业对该对手的互杀占比中位数 '+e.peer+'%')
    + (e.team==null?'':' · 敌方同场死亡占比 '+e.team+'%')
    + (e.n==null?'':' · '+(e.observed?'本方向 ':'旧格式记录 ')+e.n+' 位贡献玩家')
    + (e.observed ? (e.paired ? ' · 双向实测（较小样本 '+e.sample+' 人）' : ' · 缺少独立的双向实测') : ' · 旧数据未验证独立反向样本')
    + (e.mismatch||e.rawConflict?' · 双向数据冲突，暂停统计加分':'')
    + (e.kind==='mixed'?' · 综合统计无法确认直接优势，不计入对位分':' · 统计相关性，不证明直接机制克制');
}
/** 技能机制与实测统计分开显示，不把经验分标成胜率。 */
function mechanicTip(m){
  return (m.stale?'待复核（未加分） · ':'机制参考 · '+m.kind+' · ') + m.reason + ' · 复核 '+m.reviewed+' · 非胜率';
}
/** 一行理由：本图胜率、版本强度、风格、对拼证据、统计关联、和哪个队友搭 */
function reasonChips(r, maxEach=99){
  const ev = id=>r.partEvidence[id];
  const duel = p=>ev(p[0]).kind==='duel', mixed = p=>ev(p[0]).kind==='mixed';
  const good = r.parts.filter(p=>p[1]>=.3 && !mixed(p)).sort((a,b)=>b[1]-a[1]).slice(0, maxEach);
  const bad = r.parts.filter(p=>p[1]<=-.3 && !mixed(p)).sort((a,b)=>a[1]-b[1]).slice(0, maxEach);
  const indirect = r.parts.filter(p=>mixed(p) && Math.abs(ev(p[0]).raw)>=2)
    .sort((a,b)=>Math.abs(ev(b[0]).raw)-Math.abs(ev(a[0]).raw)).slice(0, Math.min(2,maxEach));
  const sg = r.syn.filter(p=>Math.abs(p[1])>=0.8).sort((a,b)=>b[1]-a[1]);
  const out = [];
  if(r.versionOpening) out.push('<span class="chip good">版本强势（开局回退） · 整体胜率 '+r.st.wr.toFixed(1)+'%</span>');
  else if(r.mapOpening) out.push('<span class="chip good">'+(r.confirmed?'双重支持':'仅统计')+' · 本图胜率 +'+r.mb.toFixed(1)+' 个百分点</span>');
  else if(r.mb) out.push(`<span class="chip map ${r.mb<0?'neg':''}" title="这个英雄在本图的胜率比它平时${r.mb>0?'高':'低'} ${Math.abs(r.mb).toFixed(1)} 个百分点（已按场次打折），辅助原值 ${fmt(r.mb*D.MAP_W)}；${esc(r.mapSource?.source||'全段位地图统计')}">本图胜率 ${fmt(r.mb)}%</span>`);
  if(r.rankAdjusted && r.st) out.push(`<span class="chip ${r.rankBoost>0?'good':r.rankBoost<0?'bad':''}" title="暴雪官网所选段位的英雄整体胜率 ${r.st.wr.toFixed(1)}%，不是对位胜率；按每个百分点 0.1 分、最多 ±0.25 分，英雄只计一次">段位适配 ${r.rankBoost>0?'+':''}${r.rankBoost.toFixed(2)}</span>`);
  else if(!r.versionOpening && !r.rankAdjusted && Math.abs(r.tb) >= 1.5) out.push(`<span class="chip ${r.tb>0?'good':'bad'}" title="这个英雄当前版本的整体胜率 ${r.st.wr.toFixed(1)}%，比 50% ${r.tb>0?'高':'低'} ${Math.abs(r.tb).toFixed(1)} 个百分点，辅助原值 ${fmt(r.tb*R.TIER_W)}">版本${r.tb>0?'强势':'弱势'} ${fmt(r.tb)}%</span>`);
  if(Math.abs(r.se) >= 0.3 && r.sm >= 0){
    const m = D.heroStyle(r.h.id), i = m.indexOf(Math.max(...m));
    out.push(`<span class="chip ${r.se>0?'good':'bad'}" title="按阵容风格的猜拳关系（消耗克推进、推进克突进、突进克消耗），这个英雄偏${D.STYLE_CN[i]}，对面偏${D.STYLE_CN[r.sm]}，辅助原值 ${fmt(r.se*R.STYLE_W)}">${r.se>0?'风格克':'风格被克'} · 对面${D.STYLE_SHORT[r.sm]}</span>`);
  }
  if(r.af && Math.abs(r.af) >= 0.3 && r.am >= 0) out.push(`<span class="chip ${r.af>0?'good':'bad'}" title="开局推荐：队友打法偏${D.STYLE_CN[r.am]}，这个英雄${r.af>0?'合得来':'不太搭'}，辅助原值 ${fmt(r.af*R.FIT_W)}">${r.af>0?'合队友':'不合队友'} · ${D.STYLE_SHORT[r.am]}</span>`);
  for(const [label, list, cls] of [['对拼占优',good.filter(duel),'good'],['对拼劣势',bad.filter(duel),'bad'],
                                   ['统计占优',good.filter(p=>!duel(p)),'good'],['统计劣势',bad.filter(p=>!duel(p)),'bad'],
                                   ['团战关联（不计分）',indirect,'']]){
    if(list.length) out.push('<span class="small muted">'+label+'</span>' + list.map(p=>chip(p[0],cls,mixed(p)?null:p[1],'',counterTip(ev(p[0])))).join(''));
  }
  for(const label of ['单站参考','两站一致']){
    const rows=Object.entries(r.reviews||{}).filter(([,v])=>v.label===label && v.tier>=2);
    if(rows.length) out.unshift('<span class="small muted">'+label+'</span>'+rows.slice(0,maxEach).map(([e,v])=>chip(e,v.score>0?'good':'bad',null,'',(v.score>0?'本方占优':'对手占优')+' · '+v.reason+(v.conflict?' 原始统计方向相反':''))).join(''));
  }
  if(r.targets?.length) out.unshift('<b class="pos">明确针对 '+r.targets.map(id=>esc(H[id].cn)+'（'+esc(r.strengths[id])+'）').join('、')+'</b>');
  for(const [e,c] of Object.entries(r.conditions||{}).slice(0,maxEach))out.push('<span class="small warn">'+esc(H[e].cn)+'：'+esc(c.reason)+'</span>');
  if(r.prioritized?.length) out.push('<span class="small muted">全队优先威胁：'+r.prioritized.map(id=>esc(H[id].cn)).join('、')+'</span>');
  if(r.negative?.length) out.push('<span class="small warn">明确不利对位：'+r.negative.map(id=>esc(H[id].cn)).join('、')+'</span>');
  if(r.teamCompared&&r.teamDelta!=null)out.push('<span class="small muted" title="仅使用当前与候选双方有方向证据的对位，不是胜率">共同证据 '+r.teamCompared+' 组 · 净对位变化 '+fmt(r.teamDelta)+'</span>');
  for(const risk of r.risks||[])out.push('<span class="small warn">'+esc(risk.text)+(risk.heroes?.length?'：'+risk.heroes.map(id=>esc(H[id].cn)).join('、'):'')+'</span>');
  for(const [id,reason] of Object.entries(r.staleReasons||{}))out.push('<span class="small warn">'+esc(H[id].cn)+'：'+esc(reason)+'</span>');
  if(r.reliabilityPreferred) out.push('<span class="small muted">分差 ≤1，优先证据更充分的候选</span>');
  if(Object.keys(r.evidenceBy||{}).length) out.push('<span class="small '+(r.confidence==='低'?'warn':'muted')+'" title="未知对位并不等于五五开；双站、机制或可靠对拼权重 1，单站经验 0.5">证据覆盖 '+Math.round(r.coverage*100)+'% · '+r.confidence+(r.unknown?.length?' · 未确认：'+r.unknown.map(id=>esc(H[id].cn)).join('、'):'')+'</span>');
  if(r.targets?.length && r.contextScore) out.push('<span class="small muted" title="地图、版本、熟练度和队友搭配等合并后最多调整 0.45 分">辅助调整 '+fmt(r.contextScore)+'</span>');
  if(r.experience){
    const detail=Object.entries(r.reviews).filter(([,v])=>v.score).map(([e,v])=>H[e].cn+' · '+v.label+' '+fmt(v.score)).join(' / ');
    out.push('<span class="chip" title="'+esc(detail)+'">经验 '+fmt(r.experience)+'</span>');
  }
  if(r.mechanics?.length){
    const hints = r.mechanics.filter(p=>!p[1].stale).slice(0,maxEach);
    for(const [id,m] of hints) out.push('<span class="small muted">机制'+(m.direction>0?'优':'劣')+'</span> '+chip(id,m.direction>0?'good':'bad',null,'',mechanicTip(m)));
    if(hints.length && r.mechanic) out.push('<span class="small muted" title="仅计未被经验分覆盖的机制优势或劣势，合计最多 ±3">'+(!r.statKnown && !r.experience?'仅机制，无统计 · ':'')+'机制 '+fmt(r.mechanic)+'</span>');
  }
  if(r.duo && r.duo.length && Math.abs(r.db) >= 0.5) out.push(`<span class="small muted" title="6v6 双坦搭配（duos.js 经验分），辅助原值 ${fmt(r.db*R.DUO_W)}">双坦</span>` + r.duo.map(p=>chip(p[0], p[1]>0?'good':'bad', p[1])).join(''));
  if(sg.length) out.push(`<span class="small muted" title="同队时比各自平时多赢 / 少赢的百分点，推荐分合计 ${fmt(r.sy*R.SYN_W)}">搭档</span>` + sg.map(p=>chip(p[0], p[1]>0?'good':'bad', p[1], '%')).join(''));
  return out.join(' ') || '<span class="small muted">没有明显的对位统计差异或搭配</span>';
}

/* ---------- 阵容格子 ---------- */
const TEAM_CN = {ally:'我方', enemy:'敌方'};
/** 画一队的格子到 el 里，返回这一队标题旁边的提示文字 {text, warn}。
   opts.learnWord：提示里怎么称呼自己（网页 / 桌面版） */
function renderTeam(el, team, opts={}){
  const state = Ss.state, word = opts.word || '网页';
  el.innerHTML = '';
  state[team].forEach((s,i)=>{
    const h = H[s.hero];
    const div = document.createElement('div');
    const isMe = team==='ally' && state.me===i;
    div.className = 'slot' + (h ? ' '+h.role : '') + (Ss.needsCheck(s) ? ' need' : '') + (isMe ? ' self' : '');
    const thumb = s.thumbUrl ? `<img class="thumb" src="${s.thumbUrl}" alt="">` : `<div class="thumb">${i+1}</div>`;
    let conf = '';
    if(s.manual && s.hero) conf = '<span class="conf man">手动</span>';
    else if(s.kept && s.hero) conf = s.sure ? '<span class="conf hi" title="上一张截图这一格就是它，阵亡头像四个角看着也像">阵亡 · 沿用上次</span>' : '<span class="conf lo">阵亡 · 沿用上次，请确认</span>';
    else if(s.guessed && s.hero) conf = '<span class="conf lo" title="阵亡头像中间被挡住，按四个角猜的">阵亡 · 猜的，请确认</span>';
    else if(s.conflict && s.hero && H[s.conflict]) conf = `<span class="conf lo" title="你以前把这样的头像标成了 ${esc(h ? h.cn : '')}，内置模型认为是 ${esc(H[s.conflict].cn)}；点错的话去「我的标注」删掉">我的标注和内置不一致（像${esc(H[s.conflict].cn)}），请确认</span>`;
    else if(s.score!=null && s.hero) conf = `<span class="conf ${s.sure?'hi':'lo'}"${s.mine?' title="和你以前标过的头像最像（在「我的标注」里能看到和删除）"':''}>相似度 ${Math.round(s.score*100)}%${s.sure?(s.mine?' · 我的标注':''):' · 请确认'}</span>`;
    else if(s.unknown && !s.manual) conf = '<span class="conf">未知（还没露面）</span>';
    else if(s.thumbUrl && !s.manual) conf = `<span class="conf lo">${s.dead?'阵亡 · 请手动选择':V.tplCount()?'没认出来，请选择':'还没学过，请选择'}</span>`;
    else conf = '<span class="conf"></span>';
    if(s.swapFrom && H[s.swapFrom] && h){ div.className += ' swapped'; conf = `<span class="conf sw" title="上一张截图这一格是 ${esc(H[s.swapFrom].cn)}">刚换：${esc(H[s.swapFrom].cn)} →</span>`; }
    div.innerHTML = thumb + `<button class="pick${h?'':' empty'}" aria-label="${TEAM_CN[team]}第${i+1}位">${h?esc(h.cn):'选择英雄'}</button>` + conf
      + (h ? `<button class="info" data-hero="${h.id}" title="${esc(h.cn)} 简介">i</button>` : '')
      + (team==='ally' ? `<button class="me${isMe?' on':''}" title="${isMe ? (state.meManual ? '这是你（手动标的），点一下取消' : '这是你（从截图里高亮的那行认出来的），点一下取消') : '标记这一格是你自己，会给出换人建议'}">我</button>` : '');
    div.querySelector('.pick').addEventListener('click', e=>ui.picker.toggle(team, i, e.currentTarget));
    if(team==='ally') div.querySelector('.me').addEventListener('click', ()=>Ss.toggleMe(i));
    el.appendChild(div);
  });
  const need = state[team].filter(Ss.needsCheck).length;
  const text = need ? `${need} 个需要确认，点格子改正，${word}会记住这个头像`
    : team==='enemy' ? '点格子选择或改正英雄'
    : state.me < 0 && state.ally.some(x=>H[x.hero]) ? '点格子右上角的「我」标出自己，可以看换人建议' : '';
  return {text, warn: need > 0};
}

/* ---------- 推荐列表 ---------- */
/** res = OW.recommend.recList() 的结果 */
function reviewHtml(id){
  const groups={hard:[],strong:[],danger:[],weak:[],split:[],stale:[],unknown:[]};
  for(const h of D.HEROES) if(h.id!==id){
    const p=OW.review.pair(id,h.id), state=OW.review.status(id,h.id);
    const key=p.clear ? (p.review.tier===3?'hard':'strong') :
      OW.review.pair(h.id,id).clear?'danger':p.review?.tier?'weak':state;
    groups[key].push(h.id);
  }
  const labels={hard:'明显硬克',strong:'较强克制',danger:'对手明显占优',weak:'轻微或条件性优势 · 仅供参考',split:'两站有分歧',stale:'补丁后待复核',unknown:'无明确克制 · 参考实战'};
  return '<section class="hc-sec"><h3>对位经验 <span class="sub">CounterPickGG × OW Counters</span></h3>'
    + '<p class="small muted">正分对本英雄有利，负分对对手有利。悬停查看依据。核对日期 '+OW.review.date+'</p>'
    + Object.entries(groups).filter(([,ids])=>ids.length).map(([key,ids])=>{
      const title=labels[key]+' · '+ids.length;
      const chips='<div class="chips">'+ids.map(e=>{
        const p=OW.review.pair(id,e);
        const why=[p.strength,p.review?.label,p.review?.effect,p.review?.reason,p.condition?.reason,p.staleReason,p.review?.conflict?'原始统计方向相反':'',counterTip(p.ev && {...p.ev,score:p.stat})].filter(Boolean).join(' · ');
        return chip(e,key==='danger'?'bad':['hard','strong'].includes(key)?'good':'',p.score,'',why);
      }).join(' ')+'</div>';
      return ['weak','unknown'].includes(key) ? '<details><summary>'+title+'</summary>'+chips+'</details>' : '<div class="small">'+title+'</div>'+chips;
    }).join('')+'</section>';
}
ui.reviewHtml = reviewHtml;
function recRowsHtml(res, limit=8){
  const DATA = D.DATA;
  const advice = res.ctx?.opening ? null : R.rankAdvice(res.rows.slice(0,limit));
  function group(label,items,format){
    if(!items.length) return '';
    return '<div class="small">'+label+'</div>'+items.slice(0,3).map(format).join('')
      +(items.length>3?'<details class="small"><summary>另有 '+(items.length-3)+' 组</summary>'+items.slice(3).map(format).join('')+'</details>':'');
  }
  if(cfg.poolOnly && !Hs.poolIds().length) return '<p class="muted">英雄池为空，请先添加会玩的英雄。</p>';
  if(!res.rows.length && res.ctx?.openingMode==='none') return '<p class="muted">当前候选中没有本图胜率明显提高的英雄，也没有可信版本强势候选（相应模式整体胜率 ≥51.5%）。</p>';
  if(!res.rows.length && !res.fitRows?.length && !res.riskRows?.length && !res.ctx?.opening) return '<p class="muted">'+(Hs.poolOn()?'当前英雄池':'当前候选')+'中暂无明显克制的英雄。</p>';
  const note = advice ? '<div class="small warn">'+esc(advice.notice)+'</div>'
    + group('经验参考 · CounterPickGG 与 OW Counters',advice.tips,t=>'<div class="small"><b>'+esc(t.hero)+' 对 '+esc(t.enemy)+'</b> '+esc(t.reason)
        +(t.conflict?'（全段位统计方向相反）':'')+'</div>')
    + group('单站参考 · 有机制或交火证据',advice.singles,t=>'<div class="small">'+esc(t.hero)+' 对 '+esc(t.enemy)+(t.conflict?'（统计方向相反）':'')+' '+esc(t.reason)+'</div>')
    + group('两站有分歧 · 参考实战和机制',advice.disagreements,t=>'<div class="small">'+esc(t.hero)+' 对 '+esc(t.enemy)+' · '+esc(t.reason)+'</div>')
    + (!advice.tips.length && !advice.singles.length && !advice.disagreements.length ? '<div class="small muted">暂无明确经验优势，请参考实战统计。</div>' : '') : '';
  const fits=res.fitRows?.slice(0,Math.min(3,limit))||[];
  const risks=res.riskRows?.slice(0,Math.min(3,limit))||[];
  const riskHtml=risks.length?'<div class="small warn">战术风险备选 · 不作为低风险换人首选</div>'+risks.map(r=>`<div class="rec"><div class="rank">!</div><div><span class="hname" data-hero="${r.h.id}">${esc(r.h.cn)}</span>${tierTag(r.h.id)}</div><div class="score">${fmt(r.score)}</div><div class="chips">${reasonChips(r,3)}</div></div>`).join(''):'';
  const fitHtml=fits.length?'<div class="small warn">阵容适配 · 非明确克制</div>'+fits.map(r=>`<div class="rec"><div class="rank">·</div><div><span class="hname" data-hero="${r.h.id}">${esc(r.h.cn)}</span>${tierTag(r.h.id)}${poolTag(r.h.id,r.fb)}</div><div class="score pos">${fmt(r.score)}</div><div class="chips">${reasonChips(r,3)}</div></div>`).join(''):'';
  return note + (res.rows.slice(0, limit).map((r,i)=>{
    const id = r.h.id;
    const est = DATA.estimated && DATA.estimated.includes(id) ? ' <span class="small muted">(估算)</span>' : '';
    return `<div class="rec"><div class="rank">${i+1}</div>
      <div><span class="hname" data-hero="${id}" title="查看简介">${esc(r.h.cn)}</span> <span class="small muted">${ROLE_CN[r.h.role]}</span>${!res.ctx?.opening||r.st?tierTag(id):''}${est}${id===res.mine?'<span class="tag cur">你在用</span>':''}${poolTag(id, r.fb)}${recentTag(id)}${res.needs ? (res.needs[r.h.role]>0 ? '<span class="tag need">补位</span>' : '<span class="tag full">'+ROLE_CN[r.h.role]+'已满</span>') : ''}</div>
      <div class="score ${r.score>=0?'pos':'neg'}">${fmt(r.score)}</div>
      <div class="chips">${reasonChips(r)}</div>${perkLine(id)}</div>`;
  }).join('') || `<p class="muted">${fits.length?'暂无明确克制，查看下方阵容适配。':risks.length?'暂无低风险首选，查看下方条件性风险备选。':Hs.poolOn() ? '英雄池里没有这个位置的英雄，点「英雄池」添加，或者取消「只看我的英雄池」。' : '这个位置没有可推荐的英雄。'}</p>`) + fitHtml + riskHtml;
}
/** 逐个应对 */
function threatsHtml(t){
  return t.list.map(x=>{
    const focus = x.focus ? '<span class="tag focus" title="对我方威胁最大：可优先评估或换人应对">重点针对</span>' : '';
    const threat = x.n ? `<span class="threat ${x.t>0?'neg':'pos'}" title="经验、机制与统计的对位分合计">威胁 ${fmt(x.t)}</span>` : '';
    return `<div class="ans">${chip(x.e)}${threat}${focus}${x.hits.length ? ' <span class="small muted">敌方对位占优于我方</span>' + x.hits.map(p=>chip(p[0],'bad',p[1])).join('') : ''}
      <div class="line2"><span class="muted small">综合应对 →</span> ${x.best.length?x.best.map(p=>chip(p[0],'good',p[1])).join(' '):`<span class="small muted">${x.nodata?'这个英雄暂无克制数据':'暂无明显克制的英雄'}</span>`}</div>${x.mechanics?.length?`<div class="line2"><span class="muted small">机制应对（参考） →</span> ${x.mechanics.map(p=>chip(p[0],'good',null,'',mechanicTip(p[1]))).join(' ')}</div>`:''}</div>`;
  }).join('');
}
const threatsSub = t => t.hasAllies ? '按对我方的威胁排序 · 对每个敌人的综合应对' : '对每个敌人的综合应对（选了我方英雄后会按威胁排序）';
/** 换人建议（p = OW.recommend.swapPlan()） */
function swapHtml(p){
  const {mine, role, cur, best, diff} = p, poolOn = Hs.poolOn();
  let verdict;
  if(poolOn && !Hs.poolIds().length) verdict = '<div class="verdict stay">英雄池为空，请先添加会玩的英雄。</div>';
  else if(!best && p.openingMode==='none') verdict = '<div class="verdict stay">暂无突出地图或可信版本强势候选，不建议盲目换人。</div>';
  else if(!best && p.mapOpening) verdict = '<div class="verdict stay">当前没有其他本图胜率明显提高的候选。</div>';
  else if(!best && p.riskAlts?.length) verdict='<div class="verdict stay">暂没有低风险首选，查看战术风险备选，不建议盲目换人。</div>';
  else if(!best && !p.opening) verdict = '<div class="verdict stay">当前候选中暂无明显克制的换人选择。</div>';
  else if(p.kind === 'nodata') verdict = `<div class="verdict">${esc(H[mine].cn)} 暂时没有克制数据，下面是同职业里推荐分最高的。</div>`;
  else if(p.over && p.kind === 'go') verdict = `<div class="verdict go">队友已经有够多${ROLE_CN[role]}了，建议改玩 <b class="hname" data-hero="${best.h.id}">${esc(best.h.cn)}</b>（${ROLE_CN[best.h.role]}）</div>`;
  else if(p.over) verdict = `<div class="verdict go">队友已经有够多${ROLE_CN[role]}了，建议换个缺人的职业${poolOn ? '（英雄池里没有合适的，可以取消「只看我的英雄池」）' : ''}</div>`;
  else if(p.kind === 'none') verdict = `<div class="verdict stay">${poolOn ? '英雄池里没有别的' + ROLE_CN[role] + '英雄可以换。' : '没有别的' + ROLE_CN[role] + '英雄可以换。'}</div>`;
  else if(p.comparisonUnknown) verdict = `<div class="verdict stay">版本强势参考：${esc(best.h.cn)}（${best.st.wr.toFixed(1)}%）；当前英雄缺少同模式强度数据，暂不建议盲目换人。</div>`;
  else if(p.bestType==='version') verdict = `<div class="verdict ${p.kind==='go'?'go':'stay'}">版本强势：${p.kind==='go'?'建议尝试 ':''}${esc(best.h.cn)}（整体胜率 ${best.st.wr.toFixed(1)}%，非克制）${p.kind==='go'?'':'；差别不足时按手感来'}</div>`;
  else if(p.kind === 'go' && (p.bestType==='fit'||p.bestType==='fallback')) verdict = `<div class="verdict go">${p.bestType==='fallback'?'英雄池内缓解劣势':'阵容适配'}：可尝试 <b class="hname" data-hero="${best.h.id}">${esc(best.h.cn)}</b>（+${diff.toFixed(1)}，非明确克制）</div>`;
  else if(p.kind === 'go') verdict = `<div class="verdict go">${best.coverage<.5&&!p.opening?'可尝试换成':'建议换成'} <b class="hname" data-hero="${best.h.id}">${esc(best.h.cn)}</b>：推荐分比现在的 ${esc(H[mine].cn)} 高 <b class="pos">${diff.toFixed(1)}</b></div>`;
  else if(p.kind === 'close' && best.coverage<.5&&!p.opening) verdict=`<div class="verdict stay">证据有限：${esc(best.h.cn)} 高 ${diff.toFixed(1)} 分，暂按手感来。</div>`;
  else if(p.kind === 'close') verdict = `<div class="verdict stay">差别不大：${esc(H[mine].cn)} 和同职业最好的只差 ${diff.toFixed(1)} 分，按手感来就行</div>`;
  else verdict = `<div class="verdict stay">不用换：${esc(H[mine].cn)} 已经是这一局${poolOn ? '你英雄池里' : ''}最合适的${ROLE_CN[role]}</div>`;
  if(best && !p.opening && (best.confidence==='低'||p.seen<p.total)) verdict+='<div class="small warn">'+[best.confidence==='低'?'证据有限':'',p.seen<p.total?'仅识别 '+p.seen+'/'+p.total+' 敌方英雄':''].filter(Boolean).join('，')+'，建议仅供参考。</div>';
  const row = (r, isCur) => `<div class="swap${isCur?' cur':''}"><div><span class="hname" data-hero="${r.h.id}" title="查看简介">${esc(r.h.cn)}</span>${!p.opening||r.st?tierTag(r.h.id):''}${isCur?'<span class="tag cur">你现在</span>':p.comparisonUnknown?'<span class="small muted">强度差未知</span>':`<span class="diff ${r.score>=cur.score?'pos':'neg'}">比现在 ${fmt(r.score-cur.score)}</span>`}${poolTag(r.h.id, r.fb)}${recentTag(r.h.id)}</div>
    <div class="score ${r.score>=0?'pos':'neg'}">${p.comparisonUnknown&&isCur?'暂无':fmt(r.score)}</div><div class="chips">${reasonChips(r, 3)}</div></div>`;
  const alts=p.alts.slice();
  if(best && !alts.some(r=>r.h.id===best.h.id)) alts.unshift(best);
  return verdict + row(cur,true)+alts.map(r=>row(r,false)).join('')+(p.riskAlts?.length?'<div class="small warn">风险备选 · 非首选</div>'+p.riskAlts.map(r=>row(r,false)).join(''):'');
}
function styleLine(a, e){
  let txt = `我方<b>${R.styleName(a)}</b>，敌方<b>${R.styleName(e)}</b>`;
  if(a.main >= 0 && e.main >= 0 && a.main !== e.main) txt += D.BEATS[a.main] === e.main ? '，<span class="pos">我方风格克对面</span>' : '，<span class="neg">对面风格克我方</span>';
  if(e.main >= 0) txt += `。克${D.STYLE_SHORT[e.main]}要用<b>${D.STYLE_CN[D.beatenBy(e.main)]}</b>`;
  return `<div class="mstyle small" title="三种风格像猜拳：远程消耗克抱团推进，抱团推进克突进，突进克远程消耗。每个英雄偏哪种是经验分（comps.js）">${txt}</div>`;
}
const hhmm = t => new Date(t).toTimeString().slice(0,5);
function swapLogHtml(){
  const log = Ss.swapLog;
  if(!log.length) return '';
  const impact = R.swapImpact().map(line=>'<div>'+esc(line)+'</div>').join('');
  return '<div class="slog">'+impact+'<div class="small muted">换人动态（和上一张截图比）</div>' + log.slice(0,6).map(x=>`<div class="small">
    <span class="muted">${hhmm(x.t)}</span> ${x.team==='enemy' ? '<b class="neg">敌方</b>' : '<b class="ally">我方</b>'}${x.me?'（你）':''} ${chip(x.from)} → ${chip(x.to)}</div>`).join('') + '</div>';
}
/** 这局形势：返回 {show, sub, html} */
function matchView(){
  const r = R.matchup();
  if(!r) return {show: Ss.swapLog.length > 0, sub:'', html: swapLogHtml(), win:null};
  const w = Math.round(r.win);
  const verdict = w >= 56 ? '<span class="pos">我方占优</span>' : w <= 44 ? '<span class="neg">敌方占优</span>' : '势均力敌';
  const html = `<div class="mhead"><b class="ally">我方 ${w}%</b><span>${verdict}</span><b class="neg">${100-w}% 敌方</b></div>
    <div class="mbar" title="把下面几项加起来估的胜率，限制在 10%~90%"><div class="mbar-a" style="width:${w}%"></div><div class="mbar-e"></div></div>
    <div class="chips" style="margin-top:6px">${r.parts.map(p=>`<span class="chip ${p[1]>=0.3?'good':p[1]<=-0.3?'bad':''}" title="${esc(p[2])}（单位：百分点）">${p[0]} ${fmt(p[1])}</span>`).join('')}</div>`
    + (r.sa && r.se ? styleLine(r.sa, r.se) : '') + swapLogHtml();
  return {show:true, sub: '粗略估计，仅供参考' + (r.full < 1 ? ' · 阵容没认全，已往 50% 拉' : ''), html, win:w};
}

/** 在画布上画出当前截图和头像框（预览 / 缩略图），maxW = 最宽多少像素 */
function drawShot(c, maxW=900){
  const src = Ss.src;
  if(!src) return false;
  const s = Math.min(1, maxW/src.width);
  c.width = Math.round(src.width*s); c.height = Math.round(src.height*s);
  const ctx = c.getContext('2d'); ctx.drawImage(src,0,0,c.width,c.height);
  if(Ss.hasBoxes()){
    for(const [team,color] of [['ally','#38b6ff'],['enemy','#ff4d5e']]){
      ctx.strokeStyle = color; ctx.lineWidth = 2;
      Ss.slotBoxes(team, c.width, c.height).forEach(b=>ctx.strokeRect(b[0],b[1],b[2]-b[0],b[3]-b[1]));
    }
  }
  return true;
}

/** 推荐偏好开关（两边共用一份定义）：[cfg 键, 名字, 说明, 什么时候隐藏] */
const PREFS = [
  ['teamAudit', '整队威胁与战术风险复核', '根据全队对位提高共同威胁权重，并把明确多重劣势、近身受限或削弱己方治疗覆盖的英雄列为风险备选。'],
  ['roleWeighting', '按自身职责调整对位权重', '5v5 坦克更重视敌方坦克；输出更重视敌方输出；支援更关注敌方坦克与输出。6v6 保持原权重。'],
  ['excl', '排除我方已选英雄', '队友已经选了的英雄不出现在推荐里'],
  ['fill', '优先补齐我方空位', '我方还有空位时，把缺的职业排在前面；已经满员的职业排到后面'],
  ['mapConditions', '参考地图地形条件', '仅在地图已知且地图加成启用时，对需要接近长枪线的条件性经验优势保守降权；不推断当前点位。'],
  ['mapOn', '参考地图胜率', '5v5 开局有第二来源支持时要求提升至少 1 个百分点，否则至少 2 个百分点。识别对手后以克制为主。'],
  ['mapAuto', '截图认地图', '读截图右上角的“模式 | 地图名”，自动选上地图。第一次要下载文字识别组件（几 MB），之后会缓存'],
  ['poolOnly', '只看我的英雄池', '推荐和换人建议只在你的英雄池里挑，池为空时不会推荐其他英雄'],
  ['famOn', '参考我的熟练度', '按常用程度计算辅助原值，最常玩的 +4 分，玩得少的按比例少加；手动加入英雄池、还没记录的 +2.4'],
  ['synOn', '参考队友搭配', '辅助项按队友搭配计算，两个英雄同队时比各自平时多赢的百分点 × 1.5（Counterwatch 搭档统计）', ()=>!D.hasSyn()],
  ['tierOn', '参考版本强度', '辅助项参考英雄整体胜率（默认全段位）。5v5 选段位且已识别对手后，暴雪官网所选段位胜率每偏离 50% 一个百分点计 0.1 分，最多 ±0.25 分；开局保留原有排序。', ()=>!D.hasStats()],
  ['styleOn', '参考阵容风格', '对面阵容明显偏远程消耗 / 抱团推进 / 突进时，克它的风格加分、被它克的减分（最多 ±2 分，经验分）'],
  ['openOn', '开局推荐', '还没识别出任何敌人时，不看克制，按地图胜率、和队友的搭配、和队友打法合不合来推荐'],
];
/** 改一个推荐偏好。空池也可开启严格模式，同时提示用户配置英雄池。 */
function setPref(key, on){
  cfg[key] = on; OW.util.saveCfg();
  if(key === 'mapAuto'){
    if(!on) OW.mapocr.cancelMap();
    else if(Ss.src) OW.mapocr.detectMap(Ss.src, true);
  }
  OW.emit('prefs', key);
  if(key === 'poolOnly' && on && !Hs.poolIds().length){ OW.util.toast('已开启只看英雄池。英雄池为空，请先添加会玩的英雄'); OW.emit('openPool'); }
  return true;
}
/** 推荐偏好开关画成一列复选框（放在折叠区 / 设置页里） */
function prefsHtml(){
  return PREFS.map(([k, name, tip, hide])=>hide && hide() ? '' :
    `<label class="pref" title="${esc(tip)}"><input type="checkbox" data-pref="${k}"${cfg[k] ? ' checked' : ''}> <span><b>${esc(name)}</b><span class="small muted">${esc(tip)}</span></span></label>`).join('');
}
function bindPrefs(root){
  root.addEventListener('change', e=>{
    const k = e.target.dataset && e.target.dataset.pref; if(!k) return;
    if(!setPref(k, e.target.checked)) e.target.checked = false;
  });
}
/** 折叠区标题里的一句话：和默认不一样的开关（默认只有“只看我的英雄池”是关的） */
function prefsSummary(){
  const shown = PREFS.filter(([,,,hide])=>!(hide && hide()));
  const offs = shown.filter(([k])=>k !== 'poolOnly' && !cfg[k]).map(p=>p[1]);
  const ons = shown.filter(([k])=>k === 'poolOnly' && cfg[k]).map(p=>p[1]);
  return [ons.length ? '已开：' + ons.join('、') : '', offs.length ? '已关：' + offs.join('、') : ''].filter(Boolean).join('；') || '全部按默认（点开调整）';
}

/* ---------- 英雄池网格（网页的英雄池弹窗、桌面版的英雄池页共用） ---------- */
function poolGridHtml(){
  const f = Hs.famStats();
  let html = '';
  for(const role of OW.util.ROLE_ORDER){
    // 常玩的排前面，其余按名字
    const list = D.HEROES.filter(h=>h.role===role).sort((a,b)=>(f.fam[b.id]||0)-(f.fam[a.id]||0) || a.cn.localeCompare(b.cn,'zh'));
    const n = list.filter(h=>Hs.inPool(h.id)).length;
    html += `<div class="pgroup">${ROLE_CN[role]}${n?` · ${n}`:''}</div><div class="pgrid">`
      + list.map(h=>{
        const g = f.games[h.id] || 0, on = Hs.inPool(h.id);
        const cls = [h.role, on ? 'on' : '', on && Hs.autoIn(h.id) && !Hs.manualIn(h.id) ? 'auto' : '', Hs.excluded(h.id) && Hs.autoIn(h.id) ? 'no' : ''].filter(Boolean).join(' ');
        const tip = `${h.en||h.cn}${g ? ` · 截图里用过 ${g} 局` : ''}${f.fam[h.id] ? ` · 熟练度 ${f.fam[h.id].toFixed(1)}` : ''}`;
        return `<button class="${cls}" data-pool="${h.id}" title="${esc(tip)}">${g ? `<span class="gn">${g}局</span>` : ''}${esc(h.cn)}</button>`;
      }).join('') + '</div>';
  }
  return html;
}
function poolCountText(){
  const ids = Hs.poolIds(), np = ids.length, na = ids.filter(id=>Hs.autoIn(id) && !Hs.manualIn(id)).length;
  return np ? `英雄池 ${np} 名（自动 ${na}，手动 ${np - na}）` : Hs.poolOn() ? '英雄池为空，请先添加会玩的英雄（只看英雄池已开启）' : '英雄池还是空的';
}
/** 记录了几局 + 最近几局用的英雄 */
function histStatHtml(word='网页'){
  const f = Hs.famStats();
  const recent = Hs.hist.games.filter(g=>g.shots.length).slice(-5).reverse().map(g=>{
    const sh = Hs.gameShares(g.shots);
    return Object.keys(sh).sort((a,b)=>sh[b]-sh[a]).map(h=>`${H[h] ? esc(H[h].cn) : esc(h)}${Object.keys(sh).length > 1 ? ' ' + Math.round(sh[h]*100) + '%' : ''}`).join(' / ');
  });
  return f.n
    ? `已记录 <b>${f.n}</b> 局${f.n < Hs.HIST_MIN ? `（满 ${Hs.HIST_MIN} 局才开始自动加英雄池）` : ''}。最近几局：${recent.join('；')}`
    : `还没有记录：${word === '网页' ? '粘贴记分板截图' : '游戏里按 Tab+I 截图'}、${word}认出「我」那一行（或者你手动标「我」）后，就会开始记。`;
}

/* ---------- 段位区间选择（网页顶栏、桌面版本局页共用）：版本强度分段位；对位采用全段位统计的经验权重 ---------- */
function rankPickerHtml(){
  if(!D.hasRank()) return '';
  const r = D.rankRange(), opt = (sel, list) => list.map(([v, t])=>`<option value="${v}"${String(sel)===String(v)?' selected':''}>${t}</option>`).join('');
  const ranks = D.RANK_CN.map((t,i)=>[i, t]);
  return `<span class="rankpick" title="5v5 选段位后，英雄强度用暴雪官网统计；全段位对位统计按青铜–白金 100%、翡翠–钻石 75%、大师–宗师 50% 的经验权重调整。跨段位取平均，不是实测分段位对位；6v6 保持全段位">`
    + `<label class="rank-label">段位 <select aria-label="最低段位" data-rank="lo">${opt(r ? r[0] : '', [['', '全部'], ...ranks])}</select></label>`
    + (r ? `<label class="rank-label">~ <select aria-label="最高段位" data-rank="hi">${opt(r[1], ranks)}</select></label>` : '')
    + (D.rankActive() ? '<span class="small muted">统计权重 '+Number((D.rankCounterWeight()*100).toFixed(1))+'% · 非分段位实测</span>' : '')
    + (D.rankActive() && r[1]>=7 ? '<span class="small warn">宗师数据样本不足（对位统计）</span>' : '')
    + (r && D.is6() ? '<span class="small warn">6v6 没有分段位数据，按全段位算</span>' : '') + `</span>`;
}
/** 段位选择变了：lo 选「全部」就清掉；hi 比 lo 低时两个对调 */
function bindRankPicker(root){
  root.addEventListener('change', e=>{
    const w = e.target.dataset && e.target.dataset.rank; if(!w) return;
    const r = D.rankRange();
    if(w === 'lo'){ if(e.target.value === '') D.setRank(null); else D.setRank(+e.target.value, r && r[0] !== r[1] ? Math.max(+e.target.value, r[1]) : +e.target.value); }
    else D.setRank(r ? r[0] : 0, +e.target.value);
  });
}

Object.assign(ui, {poolGridHtml, poolCountText, histStatHtml, rankPickerHtml, bindRankPicker});
Object.assign(ui, {counterTip, mechanicTip,toast, chip, tierTag, poolTag, recentTag, perkLine, reasonChips, renderTeam, TEAM_CN,
  recRowsHtml, threatsHtml, threatsSub, swapHtml, styleLine, swapLogHtml, matchView, drawShot, PREFS, setPref, prefsHtml, bindPrefs, prefsSummary});
})();
