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
/** 技能机制与实测统计分开显示，不把经验分标成胜率。 */
function mechanicTip(m){
  const adj = m.adj ? ' · 纠偏 '+(m.adj>0?'+':'')+m.adj.toFixed(1) : '';
  return (m.stale?'待复核（未加分） · ':'机制参考 · '+m.kind+adj+' · ') + m.reason + ' · 复核 '+m.reviewed;
}
function mechBadge(m){
  if(!m) return null;
  if(m.stale) return {cls:'warn', label:'待复核'};
  if(m.tag) return {cls:'aux', label:m.tag};
  if(m.direction===0) return {cls:'warn', label:m.kind==='互克提示'?'互克':m.kind==='版本提醒'?'版本提醒':'提醒'};
  if(m.direction>0) return {cls:'good', label:m.kind==='功能克制'?'功能克制':m.kind==='大招窗口'?'大招窗口':'机制优势'};
  return {cls:'bad', label:m.kind==='功能克制'?'被功能克制':'机制劣势'};
}
/* ---------- 阵容格子 ---------- */
const TEAM_CN = {ally:'我方', enemy:'敌方'};
const duoBadge=duo=>duo ? '<span class="mech-tag '+(duo.good?'good':'warn')+'">'+esc(duo.text)+'</span>' : '';
const sixNotice='6v6 开发中，推荐可能不准';
function showCounters(i){
  const id=Ss.state.enemy[i]?.hero;
  if(!H[id]) return;
  const {rows, message}=R.counterList(id);
  $('#counterTitle').textContent=H[id].cn+' 的克星';
  const src='<p class="small muted" style="margin:0 0 10px">'+esc(D.matchupSource(rows.map(row=>row.p)))+'</p>';
  $('#counterResults').innerHTML=(D.is6()?'<p class="small warn">'+sixNotice+'</p>':'')+src+(rows.length
    ? rows.map(({h,p,duo})=>{
        const b=p.mech && !p.mech.stale && (!p.mech.derived || p.mech.tag) ? mechBadge(p.mech) : null;
        const badge=b ? ' <span class="mech-tag '+b.cls+'" title="'+esc(p.mech.reason)+'">'+esc(b.label)+'</span>' : '';
        const adj=p.mechAdj ? '纠偏 '+(p.mechAdj>0?'+':'')+p.mechAdj.toFixed(1) : '';
        const detail=[p.wr!=null?'胜率 '+p.wr.toFixed(1)+'%':'', p.duel!=null?'击杀 '+R.scoreText(p.duel):'', p.team!=null?'同场死亡净值 '+R.scoreText(p.team):'', adj].filter(Boolean).join(' · ');
        const note=p.mech && !p.mech.stale && !p.mech.derived ? '<div class="counter-note">'+esc(p.mech.reason)+'</div>' : '';
        return '<div class="counter-row"><div class="counter-main"><div class="counter-top">'+chip(h.id,'good',null)+duoBadge(duo)+badge+(detail?' <span class="small muted">'+esc(detail)+'</span>':'')+'</div>'+note+'</div><b class="pos">'+esc(R.scoreText(p.value))+'</b></div>';
      }).join('')
      +(message ? '<p class="small warn" style="margin:8px 0 0">'+esc(message)+'</p>' : '')
    : '<p class="muted">'+esc(message || '数据不足')+'</p>');
  $('#counterDialog').showModal();
}

function counterKey(e){
  if($('#counterDialog').open) return true; // 原生对话框处理 Esc
  if(e.defaultPrevented || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
    !/^[1-6]$/.test(e.key) || e.target.isContentEditable || e.target.closest('input,textarea,select') ||
    $('.modal.open,#setDrawer.open,#thumb.big,#page-game:not(.on),dialog[open]') ||
    ui.picker.isOpen || ui.mapPicker.isOpen || ui.card.hero) return false;
  showCounters(Number(e.key)-1);
  return true;
}

/** 画一队的格子，返回标题旁边的提示文字。 */
function renderTeam(el, team, opts={}){
  const state = Ss.state, word = opts.word || '网页';
  el.innerHTML = '';
  state[team].forEach((s,i)=>{
    const h = H[s.hero];
    const div = document.createElement('div');
    const isMe = team==='ally' && state.me===i;
    div.className = 'slot' + (h ? ' '+h.role : '') + (Ss.needsCheck(s) ? ' need' : '') + (isMe ? ' self' : '');
    const thumb = s.thumbUrl ? `<img class="thumb" src="${s.thumbUrl}" alt="">` : `<span class="thumb">${i+1}</span>`;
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
    const lookup=team==='enemy' && h;
    const portrait=lookup ? `<button class="lookup" title="查${esc(h.cn)}的克星（${i+1}）">${thumb}</button>` : thumb;
    div.innerHTML = `<div class="slot-pic">${portrait}</div>`
      + `<div class="slot-main"><button class="pick${h?'':' empty'}" aria-label="${TEAM_CN[team]}第${i+1}位">${h?esc(h.cn):'选择英雄'}</button>${conf}</div>`
      + `<div class="slot-act">${h ? `<button class="info" data-hero="${h.id}" title="${esc(h.cn)} 简介">i</button>` : ''}`
      + `${team==='ally' ? `<button class="me${isMe?' on':''}" title="${isMe ? (state.meManual ? '这是你（手动标的），点一下取消' : '这是你（从截图里高亮的那行认出来的），点一下取消') : '标记这一格是你自己，会给出换人建议'}">我</button>` : ''}</div>`;
    if(lookup) div.querySelector('.lookup').onclick=()=>showCounters(i);
    div.querySelector('.pick').addEventListener('click', e=>ui.picker.toggle(team, i, e.currentTarget));
    if(team==='ally') div.querySelector('.me').addEventListener('click', ()=>Ss.toggleMe(i));
    el.appendChild(div);
  });
  const need = state[team].filter(Ss.needsCheck).length;
  const text = need ? `${need} 个需要确认，点格子改正，${word}会记住这个头像`
    : team==='enemy' ? `点名字改选，点头像或按 1–${state.enemy.length} 查克星`
    : state.me < 0 && state.ally.some(x=>H[x.hero]) ? '点格子右上角的「我」标出自己，可以看换人建议' : '';
  return {text, warn: need > 0};
}

const rateCls = v => !Number.isFinite(v) || Math.abs(v) < 0.05 ? 'muted' : v > 0 ? 'pos' : 'neg';
function duelTip(p){
  const parts=[H[p.id]?.cn];
  if(Number.isFinite(p.wr)) parts.push('韩服胜率 '+p.wr.toFixed(1)+'%'+(Number.isFinite(p.wrEdge)?'（去基线'+(p.wrEdge>=0?'+':'')+p.wrEdge.toFixed(1)+'）':''));
  if(p.mineDuel) parts.push('对位击杀 '+p.mineDuel.share+'%'+(Number.isFinite(p.duel)?'（去基线'+(p.duel>=0?'+':'')+p.duel.toFixed(1)+'）':''));
  if(p.mineTeam) parts.push('同场死亡 '+p.mineTeam.share+'%'+(p.team!=null?'（净值 '+R.scoreText(p.team)+'）':''));
  if(p.mechAdj) parts.push('机制纠偏 '+(p.mechAdj>0?'+':'')+p.mechAdj.toFixed(1));
  if(p.mech && !p.mech.stale) parts.push(p.mech.kind+'：'+p.mech.reason);
  return parts.filter(Boolean).join(' · ');
}
function mechNotesHtml(r){
  const all=(r.mechanics||[]).filter(p=>p.mech && !p.mech.stale);
  if(!all.length) return '';
  const manual=all.filter(p=>!p.mech.derived);
  const shown=(manual.length ? manual.slice(0,3) : all.slice(0,2));
  return '<div class="mech-notes">'+shown.map(p=>{
    const b=mechBadge(p.mech);
    const adj=p.mechAdj ? '（纠偏 '+(p.mechAdj>0?'+':'')+p.mechAdj.toFixed(1)+'）' : '';
    return '<div class="mech-row"><span class="mech-tag '+b.cls+'">'+esc(b.label)+'</span><span><b>对 '+esc(H[p.id].cn)+adj+'</b>：'+esc(p.mech.reason)+'</span></div>';
  }).join('')+'</div>';
}
function duelDetails(r, opts={}){
  if(!r.matchups.length) return '<p class="small muted">数据不足</p>';
  const item=(p,cls)=>'<span class="m-item">'+chip(p.id,cls,null,'',duelTip(p))+'<b>'+esc(R.scoreText(p.value))+'</b></span>';
  const group=(label,list,cls,fallback)=>'<div class="chips"><span class="chips-lbl">'+label+'</span>'+
    (list.map(p=>item(p,cls)).join('') || '<span class="small muted">'+fallback+'</span>')+'</div>';
  const six=D.is6();
  const stat=(raw,net)=>raw==null ? '—' : raw+'%'+(net==null?'':' <small class="muted">('+R.scoreText(net)+')</small>');
  const rows=[...r.matchups].reverse().map(p=>{
    const tag=p.value>R.EVEN_BAND+1e-9?'<span class="pos">好打</span>':p.value<-R.EVEN_BAND-1e-9?'<span class="neg">难打</span>':'<span class="muted">均势</span>';
    const wr=six?'':'<td class="num">'+stat(p.wr?.toFixed(1),p.wrEdge)+'</td>';
    const kill=stat(p.mineDuel?.share,p.duel), team=stat(p.mineTeam?.share,p.team);
    const adjTip=p.mech && !p.mech.stale ? ' title="'+esc(p.mech.kind+'：'+p.mech.reason)+'"' : '';
    const adj=p.mechAdj
      ? '<span class="'+rateCls(p.mechAdj)+'"'+adjTip+'>'+(p.mechAdj>0?'+':'')+p.mechAdj.toFixed(1)+'</span>'
      : p.mech && !p.mech.stale ? '<span class="muted"'+adjTip+'>提示</span>' : '<span class="muted">—</span>';
    return '<tr><td>'+chip(p.id)+'</td><td class="num '+rateCls(p.value)+'"><b>'+esc(R.scoreText(p.value))+'</b></td>'+wr+'<td class="num">'+kill+'</td><td class="num">'+team+'</td><td class="num">'+adj+'</td><td>'+tag+'</td></tr>';
  });
  const miss=opts.showMissing && r.missing.length ? '<p class="small warn">'+esc(R.missingText(r.missing))+'</p>' : '';
  const mechBox=opts.hideMechanics ? '' : mechNotesHtml(r);
  return group('难打',r.bad,'bad','暂无')+
    group('好打',r.good,'good',!r.target && r.note ? esc(r.note) : '暂无')+
    (r.good.length && r.note && !r.target ? '<p class="rec-note">'+esc(r.note)+'</p>' : '')+
    mechBox+
    miss+
    '<details class="duel"><summary>查看对位明细与机制纠偏（'+rows.length+'）</summary>'+
    '<table><thead><tr><th>对手</th><th class="num">综合分</th>'+(six?'':'<th class="num">韩服胜率</th>')+
    '<th class="num">对位击杀</th><th class="num">同场死亡</th><th class="num">机制纠偏</th><th>判定</th></tr></thead><tbody>'+
    rows.join('')+'</tbody></table><p class="small muted">括号内为扣除双方职责基线后的净值。'+esc(D.footText(r.matchups))+'</p></details>';
}
function renderMatchups(res){
  const {current,enemies,verdict,role,opening}=res;
  document.querySelector('#roleSeg').style.display=current && !D.is6()?'none':'';
  document.querySelectorAll('#roleSeg button').forEach(b=>b.classList.toggle('on',b.dataset.role===role));
  if(opening){
    const roleNote=opening.roleSource ? ' · '+(opening.roleSource==='manual'?'手动指定':'已识别职责')+'：'+OW.util.ROLE_CN[role] : '';
    const poolNote=cfg.poolOnly ? ' · 只看英雄池' : '';
    document.querySelector('#footNote').textContent='开局参考，不看敌方克制；对面英雄确定并再次截图后自动切换为对位推荐。';
    document.querySelector('#recSub').textContent=opening.mode==='map'
      ? '开局推荐 · '+opening.mapName+' · 双重支持优先（提升 ≥1 个百分点），仅统计需 ≥2 个百分点'+roleNote+poolNote
      : opening.mode==='version'
        ? '开局推荐 · '+(opening.mapName && D.mapActive() ? opening.mapName+' 暂无突出本图候选，' : '')+'改看版本强势（≥51.5% · '+opening.statLabel+'） · 不看敌人克制'+roleNote+poolNote
        : '开局推荐 · 暂无满足地图或版本强势门槛的候选 · 不看敌人克制'+roleNote+poolNote;
    const fmtOp=r=>opening.mode==='map'
      ? {val:R.scoreText(r.mb),lbl:' 本图',cls:rateCls(r.mb)}
      : r.st ? {val:r.st.wr.toFixed(1)+'%',lbl:' 整体胜率',cls:r.st.wr>=51.5?'pos':r.st.wr<48.5?'neg':''}
        : {val:'暂无数据',lbl:'',cls:'muted'};
    const curBlock=current
      ? (()=>{ const c=fmtOp(current); return '<div class="cur-stage"><div class="cur-top">'+
          '<span class="cur-hero" data-hero="'+current.h.id+'"><span class="dot" style="background:var(--'+current.h.role+')"></span>'+esc(current.h.cn)+'</span>'+
          '<span class="cur-rate '+c.cls+'">'+esc(c.val)+'<span class="cur-rate-lbl">'+c.lbl+'</span></span>'+
          '<div class="verdict '+res.level+'">'+esc(verdict)+'</div></div></div>'; })()
      : '<div class="verdict '+res.level+'">'+esc(verdict)+'</div>';
    const picks=res.rows.map((r,idx)=>{
      const s=fmtOp(r);
      return '<section class="hero-pick"><h3>'+
        '<span class="pick-rk">0'+(idx+1)+'</span>'+
        '<span class="pick-name" data-hero="'+r.h.id+'"><span class="dot" style="background:var(--'+r.h.role+')"></span>'+esc(r.h.cn)+'</span>'+
        (r.openingTag?'<span class="pick-tag">'+esc(r.openingTag)+'</span>':'')+duoBadge(r.duo)+
        '<span class="pick-rate '+s.cls+'">'+esc(s.val)+'</span></h3>'+
        (r.note?'<p class="rec-note">'+esc(r.note)+'</p>':'')+'</section>';
    }).join('');
    document.querySelector('#recList').innerHTML=(res.hint?'<p class="small muted formation-hint">'+esc(res.hint)+'</p>':'')+curBlock+(picks?'<div class="picks-grid">'+picks+'</div>':'');
    return;
  }
  const show=current && enemies.length;
  document.querySelector('#footNote').textContent=D.footText(res.pairs);
  document.querySelector('#recSub').textContent=(enemies.length ? '已识别 '+enemies.length+' 人 · ' : '')+D.matchupSource(res.pairs)+' · ±0.5 以内为均势，正分好打、负分难打';
  const curBlock=show
    ? '<div class="cur-stage"><div class="cur-top">'+
        '<span class="cur-hero" data-hero="'+current.h.id+'"><span class="dot" style="background:var(--'+current.h.role+')"></span>'+esc(current.h.cn)+'</span>'+
        '<span class="cur-rate '+rateCls(current.score)+'">'+esc(R.scoreText(current.score))+'<span class="cur-rate-lbl"> 综合分</span></span>'+
        '<div class="verdict '+res.level+'">'+esc(verdict)+'</div>'+
      '</div>'+duelDetails(current)+'</div>'
    : '<div class="verdict '+res.level+'">'+esc(verdict)+'</div>';
  const extra=res.special || res.preview;
  const option=extra ? '<aside class="practice-option"><strong>'+
    (res.special?'专项备选':'手选参考')+'</strong> <span class="pick-name" data-hero="'+esc(extra.h.id)+'">'+esc(extra.h.cn)+'</span> '+
    '<b class="'+rateCls(extra.score)+'">'+esc(R.scoreText(extra.score))+'</b> '+
    esc(extra.reason || R.missingText(extra.missing))+'</aside>' : '';
  const mapHint=res.mapHint ? '<p class="small muted terrain">'+esc(res.mapHint)+'</p>' : '';
  const picks=res.rows.map((r,idx)=>
    '<section class="hero-pick"><h3>'+
      (r.target ? '<span class="pick-tag">'+esc(r.note)+'</span>' : '<span class="pick-rk">0'+(idx+1)+'</span>')+
      '<span class="pick-name" data-hero="'+r.h.id+'"><span class="dot" style="background:var(--'+r.h.role+')"></span>'+esc(r.h.cn)+'</span>'+duoBadge(r.duo)+
      '<span class="pick-rate '+rateCls(r.score)+'">'+esc(R.scoreText(r.score))+'</span>'+
    '</h3>'+(r.practice?'<p class="rec-note">'+esc(r.practice)+'</p>':'')+
    (r.caution?'<p class="small warn">'+esc(r.caution)+'</p>':'')+(r.missing.length?'<p class="small warn">'+esc(R.missingText(r.missing))+'</p>':'')+duelDetails(r)+'</section>'
  ).join('');
  document.querySelector('#recList').innerHTML=(res.hint?'<p class="small muted formation-hint">'+esc(res.hint)+'</p>':'')+curBlock+option+mapHint+(res.warning?'<p class="small warn">'+esc(res.warning)+'</p>':'')+(picks?'<div class="picks-grid">'+picks+'</div>':'');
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
  ['mapAuto', '截图认地图', '读截图右上角的“模式 | 地图名”，自动选上地图。第一次要下载文字识别组件（几 MB），之后会缓存'],
  ['poolOnly', '只看我的英雄池', '推荐和换人建议只在你的英雄池里挑，池为空时不会推荐其他英雄'],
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

function rankPickerHtml(){
  const rankTip='6v6 仅全段位实测，段位筛选仅对 5v5 生效';
  const tip=sixNotice+'。'+rankTip;
  const notice=D.is6() ? '<span class="small warn"><strong>'+sixNotice+'</strong><br>'+rankTip+'</span>' : '';
  if(!D.hasRank() && !D.rankRange()) return notice;
  const r = D.rankRange(), opt = (sel, list) => list.map(([v, t])=>`<option value="${v}"${String(sel)===String(v)?' selected':''}>${t}</option>`).join('');
  const ranks = D.RANK_CN.map((t,i)=>[i, t]);
  return `<span class="rankpick" title="${D.is6()?tip:'按所选段位读取真实对阵胜率，跨段位按官网权重合并'}">`
    + `<label class="rank-label">段位 <select aria-label="最低段位" data-rank="lo">${opt(r ? r[0] : '', [['', '全段位'], ...ranks])}</select></label>`
    + (r ? `<label class="rank-label">~ <select aria-label="最高段位" data-rank="hi">${opt(r[1], ranks)}</select></label>` : '')
    + notice + `</span>`;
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
Object.assign(ui,{duelDetails,mechanicTip,mechBadge,toast,chip,tierTag,renderTeam,counterKey,TEAM_CN,
  renderMatchups,drawShot,PREFS,setPref,prefsHtml,bindPrefs,prefsSummary});
})();
