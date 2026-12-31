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
  return (m.stale?'待复核（未加分） · ':'机制参考 · '+m.kind+' · ') + m.reason + ' · 复核 '+m.reviewed+' · 非胜率';
}
/* ---------- 阵容格子 ---------- */
const TEAM_CN = {ally:'我方', enemy:'敌方'};
function showCounters(i){
  const id=Ss.state.enemy[i]?.hero;
  if(!H[id]) return;
  const rows=R.countersFor(id);
  $('#counterTitle').textContent=H[id].cn+' 的克星';
  $('#counterResults').innerHTML=rows.length
    ? rows.map(({h,p})=>'<p><b>'+esc(h.cn)+'</b>　对位 '+R.signed(p.value)+
      '　互杀占比高出均值 '+p.mine.delta.toFixed(1)+' 个百分点</p>').join('')
    : '<p>当前可选英雄中暂无达标克星</p>';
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
    div.innerHTML = portrait + `<button class="pick${h?'':' empty'}" aria-label="${TEAM_CN[team]}第${i+1}位">${h?esc(h.cn):'选择英雄'}</button>` + conf
      + (h ? `<button class="info" data-hero="${h.id}" title="${esc(h.cn)} 简介">i</button>` : '')
      + (team==='ally' ? `<button class="me${isMe?' on':''}" title="${isMe ? (state.meManual ? '这是你（手动标的），点一下取消' : '这是你（从截图里高亮的那行认出来的），点一下取消') : '标记这一格是你自己，会给出换人建议'}">我</button>` : '');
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

function duelDetails(r){
  const group=(label,list,cls,side)=>'<div class="chips">'+label+'　'+
    (list.map(p=>chip(p.id,cls,null)+' <b>'+p[side].share+'%</b>').join('　')||(side==='mine' && r.note ? esc(r.note) : '暂无明确克制'))+'</div>';
  const stat=x=>x ? x.share+'% <small class="muted">('+x.players+')</small><br><small>同职责均值 '+(x.average==null?'—':x.average.toFixed(1)+'%')+'</small>' : '—';
  const rows=r.matchups.filter(p=>p.id!==r.h.id).map(p=>
    '<tr><td>'+chip(p.id)+'</td><td>'+stat(p.mine)+'</td><td>'+stat(p.enemy)+'</td><td>'+R.signed(p.value)+'</td></tr>');
  return group('谁克我（对方互杀占比）',r.bad,'bad','enemy')+
    group('我克谁（我的互杀占比）',r.good,'good','mine')+
    (r.good.length && r.note && !r.target ? '<p>'+esc(r.note)+'</p>':'')+
    (rows.length?'<details class="duel"><summary>查看双方互杀占比和同职责均值</summary>'+
      '<table><thead><tr><th>对手</th><th>我方英雄</th><th>对方英雄</th><th>我的对位分</th></tr></thead><tbody>'+
      rows.join('')+'</tbody></table><p class="small muted">括号内为贡献数据的玩家数。双方独立统计，合计可能不是 100%。互杀占比不是单挑胜率。</p></details>':'');
}
function renderMatchups(res){
  const {current,enemies,verdict,role}=res;
  const heading=r=>chip(r.h.id,'',null)+'　平均 '+R.signed(r.score);
  const show=current && enemies.length;
  document.querySelector('#roleSeg').style.display=current?'none':'';
  document.querySelectorAll('#roleSeg button').forEach(b=>b.classList.toggle('on',b.dataset.role===role));
  document.querySelector('#recSub').textContent=enemies.length?'已识别 '+enemies.length+' 人 · 互杀占比比同职责平均高至少 '+R.DUEL_MARGIN+' 个百分点，且对位分 ≥ +'+R.COUNTER+' 才算克制':'';
  document.querySelector('#recList').innerHTML=(show?'<p>'+heading(current)+'</p>'+duelDetails(current):'')+
    '<div class="verdict '+res.level+'">'+esc(verdict)+'</div>'+(res.warning?'<p class="warn">'+esc(res.warning)+'</p>':'')+
    res.rows.map(r=>'<section class="hero-pick"><h3>'+(r.target?esc(r.note)+'　':'综合　')+heading(r)+'</h3>'+(r.missing.length?'<p class="warn">'+esc(R.missingText(r.missing))+'</p>':'')+duelDetails(r)+'</section>').join('');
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
  if(!D.hasRank()) return '';
  const r = D.rankRange(), opt = (sel, list) => list.map(([v, t])=>`<option value="${v}"${String(sel)===String(v)?' selected':''}>${t}</option>`).join('');
  const ranks = D.RANK_CN.map((t,i)=>[i, t]);
  return `<span class="rankpick" title="段位仅用于查看英雄胜率，不影响对位推荐">`
    + `<label class="rank-label">段位 <select aria-label="最低段位" data-rank="lo">${opt(r ? r[0] : '', [['', '全部'], ...ranks])}</select></label>`
    + (r ? `<label class="rank-label">~ <select aria-label="最高段位" data-rank="hi">${opt(r[1], ranks)}</select></label>` : '')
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
Object.assign(ui,{duelDetails,mechanicTip,toast,chip,tierTag,renderTeam,counterKey,TEAM_CN,
  renderMatchups,drawShot,PREFS,setPref,prefsHtml,bindPrefs,prefsSummary});
})();
