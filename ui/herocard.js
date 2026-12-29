/* OWPick 共用界面 · 英雄卡片（右侧抽屉）：快速上手、站位要点、威能推荐、克制关系、搭档、最近改动、技能。
   点页面上任何带 data-hero 的英雄名 / 标签都会打开它 */
'use strict';
(function(){
const OW = window.OW;
const {esc, cfg, ROLE_CN} = OW.util;
const D = OW.data, H = D.H, R = OW.recommend, Hs = OW.history, Ss = OW.session;
const ui = OW.ui = OW.ui || {};
const $ = s => document.querySelector(s);

let built = false, cardHero = null;
function build(){
  if(built) return; built = true;
  const a = document.createElement('aside');
  a.id = 'heroCard'; a.setAttribute('role', 'dialog'); a.setAttribute('aria-label', '英雄简介'); a.setAttribute('aria-hidden', 'true');
  a.innerHTML = '<div id="hcHead"><div><h2 id="hcName"></h2><div class="meta" id="hcMeta"></div></div><span class="spacer"></span><button id="hcPool" title="加入 / 移出我的英雄池"></button><button id="hcClose" aria-label="关闭">关闭</button></div><div id="hcBody"></div>';
  document.body.appendChild(a);
  $('#hcClose').onclick = closeCard;
  $('#hcPool').onclick = ()=>{ if(cardHero) Hs.togglePool(cardHero); };
}
const TIER_CN = R.TIER_CN;
function perkSection(id){
  const plan = R.perkPlan(id); if(!plan) return '';
  const hasEnemy = Ss.state.enemy.some(s=>H[s.hero]);
  const sub = (hasEnemy ? '按当前敌方阵容' + (D.curMap() ? '和地图' : '') : '还没选敌方英雄，先按通用情况') + ' · 经验规则';
  return `<h3>威能推荐 <span class="sub">${sub}</span></h3>` + plan.map(t=>{
    const pick = t.best && !t.close ? t.best : null;
    return `<div class="pk-tier${pick?' has':''}"><div class="pk-tl">${TIER_CN[t.tier]}${t.best && t.close ? '<span>两个都行，看习惯</span>' : ''}</div>`
      + t.ps.map(p=>{
        const on = p===pick;
        const why = on && p.why.length ? '（' + p.why.slice(0,2).join('；') + '）' : '';
        return `<div class="perk${on?' on':''}"><span class="pi">${p.icon?`<img src="${esc(p.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</span>
          <div><div class="pn"><b>${esc(p.cn)}</b>${on?'<span class="tag pick">推荐</span>':''}</div><div class="pd">${esc(p.desc)}</div>${p.note?`<div class="pw">${esc(p.note)}${esc(why)}</div>`:''}</div></div>`;
      }).join('') + '</div>';
  }).join('');
}
function openCard(id){
  const h = H[id]; if(!h) return;
  build();
  ui.picker && ui.picker.close(); cardHero = id;
  const info = D.heroInfo(id), g = D.GUIDES[id], chip = ui.chip, tierTag = ui.tierTag;
  $('#hcHead').className = h.role;
  $('#hcName').textContent = h.cn;
  const hp = info && info.hp;
  $('#hcMeta').innerHTML = `${ROLE_CN[h.role]||''}${h.en && h.en!==h.cn ? ' · '+esc(h.en) : ''}`
    + (hp ? ` · <span class="hp"><i>生命 ${hp.health}</i>${hp.armor?`<i class="ar">护甲 ${hp.armor}</i>`:''}${hp.shields?`<i class="sh">护盾 ${hp.shields}</i>`:''}</span>` : '');
  const st = D.heroStat(id), sty = D.heroStyle(id);
  // 每段包一层 nowrap，窄的时候整段换行，不会把“风格：推进”拆成两行
  if(st || sty) $('#hcMeta').innerHTML += '<br>' + [st ? `${D.statMode(id)} 胜率 ${st.wr.toFixed(1)}%${st.pr==null ? tierTag(id) : ''}` : '',
    st && st.pr!=null ? `出场率 ${st.pr}%${tierTag(id)}` : '',
    sty ? `风格：${sty.map((v,i)=>v >= 0.3 ? D.STYLE_SHORT[i] : '').filter(Boolean).join(' / ')}` : '']
    .filter(Boolean).map(s=>`<span class="nw">${s}</span>`).join(' · ');
  let html = '';
  if(g){
    html += `<section class="hc-sec"><h3>快速上手</h3>${g.tag?`<div class="hc-tag">${esc(g.tag)}</div>`:''}
      <ul class="hc-tips">${(g.tips||[]).map(t=>`<li>${esc(t)}</li>`).join('')}</ul></section>`;
  }
  // 站位要点：通用一句 + 当前地图模式 × 细分定位
  const pos = (window.OWPICK_POS||{})[id], m = D.curMap();
  const modeTip = m && (window.OWPICK_MODE_TIPS||{})[m.mode]?.[h.sub];
  if(pos || modeTip){
    html += `<section class="hc-sec"><h3>站位要点 <span class="sub">${m ? `${esc(m.cn)} · ${m.stadium?'角斗领域 ':''}${D.MODE_CN[m.mode]||''}` : '选了地图后会按地图模式补充建议'}</span></h3>
      <ul class="hc-tips">${pos?`<li>${esc(pos)}</li>`:''}${modeTip?`<li><b>${esc(D.MODE_CN[m.mode]||'')}图${D.SUB_CN[h.sub]?'·'+D.SUB_CN[h.sub]:''}：</b>${esc(modeTip)}</li>`:''}</ul></section>`;
  }
  const pkHtml = perkSection(id);
  if(pkHtml) html += `<section class="hc-sec" id="hcPerks">${pkHtml}</section>`;
  html += ui.reviewHtml(id);
  // 原始指数与经过证据降权的推荐分分开展示，不把团战关联称为直接克制。
  const others = D.HEROES.filter(x=>x.id!==id).map(x=>{const p=OW.review.pair(id,x.id);return [x.id,p.ev && {...p.ev,score:p.stat}];}).filter(p=>p[1]);
  if(others.length){
    const top = (sign,kind) => others.filter(p=>sign*p[1].score>=.3 && (kind==='duel'?p[1].kind==='duel':p[1].kind!=='duel' && p[1].kind!=='mixed'))
      .sort((a,b)=>sign*(b[1].score-a[1].score)).slice(0,4);
    const mixed = others.filter(p=>p[1].kind==='mixed' && Math.abs(p[1].raw)>=2)
      .sort((a,b)=>Math.abs(b[1].raw)-Math.abs(a[1].raw)).slice(0,4);
    const groups = [['对拼占优',top(1,'duel'),'good'],['对拼劣势',top(-1,'duel'),'bad'],
                    ['统计占优',top(1,'stat'),'good'],['统计劣势',top(-1,'stat'),'bad'],['团战关联（不计分）',mixed,'']];
    const mb = D.mapBonus(id);
    html += `<section class="hc-sec"><h3>统计参考 <span class="sub">仅显示对推荐分的调整</span></h3>`
      + groups.filter(g=>g[1].length).map(([label,rows,cls])=>`<div class="chips" style="margin:0 0 4px"><span class="small muted">${label}</span>${rows.map(p=>chip(p[0],cls,p[1].kind==='mixed'?null:p[1].score,'',ui.counterTip(p[1]))).join('')}</div>`).join('')
      + (!groups.some(g=>g[1].length)?'<p class="small muted">没有明显的对位统计差异。</p>':'')
      + (D.curMap() && cfg.slots < 6 ? `<div class="small" style="margin-top:4px">在${esc(D.curMap().cn)}的胜率比平时 <b class="${mb>=0?'pos':'neg'}">${mb>=0?'+':''}${mb.toFixed(1)}%</b></div>` : '') + '</section>';
  }
  const mechanics = D.HEROES.filter(x=>x.id!==id).map(x=>[x.id,D.mechanicalEvidence(id,x.id)]).filter(p=>p[1]);
  if(mechanics.length) html += `<section class="hc-sec"><h3>技能机制参考 <span class="sub">非硬克、非胜率 · ${D.MECHANIC_REVIEW} 复核</span></h3><ul class="hc-tips">`
    + mechanics.map(([e,m])=>`<li>${chip(e,m.stale?'':m.direction>0?'good':'bad',null,'',ui.mechanicTip(m))} <b>${m.stale?'待复核':m.direction>0?'机制优势':'机制劣势'}</b> · ${esc(m.reason)}</li>`).join('')+'</ul></section>';
  // 搭档：同队时比各自平时多赢 / 少赢的百分点
  const duo = D.HEROES.filter(x=>x.id!==id).map(x=>[x.id, D.S(id, x.id)]).filter(p=>p[1]!=null);
  if(duo.length){
    const good = duo.filter(p=>p[1]>=0.3).sort((a,b)=>b[1]-a[1]).slice(0,5);
    const bad = duo.filter(p=>p[1]<=-0.3).sort((a,b)=>a[1]-b[1]).slice(0,3);
    html += `<section class="hc-sec"><h3>搭档 <span class="sub">同队时比各自平时多赢的百分点</span></h3>
      <div class="chips" style="margin:0 0 4px"><span class="small muted">最搭</span>${good.map(p=>chip(p[0],'good',p[1],'%')).join('')||'<span class="small muted">没有明显的</span>'}</div>
      <div class="chips" style="margin:0"><span class="small muted">不太搭</span>${bad.map(p=>chip(p[0],'bad',p[1],'%')).join('')||'<span class="small muted">没有明显的</span>'}</div></section>`;
  }
  // 最近改动
  const mode = D.patchMode(), all = D.heroPatches(id), ps = D.modePatches(id);
  html += `<section class="hc-sec"><h3>最近改动 <span class="sub">${mode} · 官方补丁说明</span></h3>`;
  if(ps.length){
    html += ps.map(p=>{
      const dir = D.patchDir(p);
      const badge = p.k==='fix' ? '<span class="tag patch">错误修正</span>' : dir>0 ? '<span class="tag patch up">偏加强</span>' : dir<0 ? '<span class="tag patch down">偏削弱</span>' : '<span class="tag patch">调整</span>';
      return `<div class="patch"><div class="ph"><b>${esc(p.d)}</b>${D.daysAgo(p.d)<=D.RECENT_DAYS?'<span class="small" style="color:var(--accent)">新</span>':''}${badge}</div>
        ${p.dev?`<div class="dev">${esc(p.dev)}</div>`:''}
        ${p.g.map(g=>`${g[0]?`<div class="gt">${esc(g[0])}</div>`:''}<ul>${g[1].map(l=>`<li class="${l[1]>0?'up':l[1]<0?'down':''}">${esc(l[0])}</li>`).join('')}</ul>`).join('')}</div>`;
    }).join('') + '<p class="small muted">▲▼ 是按数值变化粗略判断的加强 / 削弱，仅供参考。</p>';
  }else{
    html += `<p class="small muted">${all.length ? `最近几次补丁里没有 ${mode} 模式下的改动。` : '最近几次补丁里没有这个英雄的改动。'}</p>`;
  }
  html += '</section>';
  if(info && info.ab && info.ab.length){
    html += `<details class="hc-sec"${g?'':' open'}><summary>技能（${info.ab.length}）</summary>
      <div class="hc-ab" style="margin-top:6px">${info.ab.map(a=>`<b>${esc(a[0])}</b><span>${esc(a[1])}</span>`).join('')}</div></details>`;
  }
  if(!g && !info) html += '<p class="small muted">暂时没有这个英雄的简介。</p>';
  $('#hcBody').innerHTML = html; $('#hcBody').scrollTop = 0;
  renderCardPool();
  const card = $('#heroCard'); card.classList.add('open'); card.setAttribute('aria-hidden', 'false');
}
function closeCard(){ cardHero = null; const c = $('#heroCard'); if(!c) return; c.classList.remove('open'); c.setAttribute('aria-hidden', 'true'); }
function renderCardPool(){
  const b = $('#hcPool'); if(!b) return;
  const on = !!cardHero && Hs.inPool(cardHero);
  b.textContent = on ? '★ 在英雄池' : '☆ 加入英雄池'; b.classList.toggle('on', on);
}
/** 卡片开着时重新画一遍（换了地图 / 模式，卡片内容跟着变） */
const refreshCard = () => { if(cardHero) openCard(cardHero); };
/** 阵容变了只刷新威能推荐（不重建整张卡，免得滚动位置跳回顶部） */
const refreshPerks = () => { if(cardHero){ const el = $('#hcPerks'); if(el) el.innerHTML = perkSection(cardHero); } };

// 点任何带 data-hero 的英雄名 / 标签都能打开卡片；点别处关掉（keepOpen 里的区域除外，比如顶栏切 5v5 / 6v6，方便对照两种模式的改动）
const card = {keepOpen: '#heroCard, .ow-pop'};
document.addEventListener('click', e=>{
  const t = e.target.closest('[data-hero]');
  if(t){ e.stopPropagation(); openCard(t.dataset.hero); return; }
  if(cardHero && !e.target.closest(card.keepOpen)) closeCard();
});
OW.on('map', refreshCard);
OW.on('pool', renderCardPool);
OW.on('shot', info=>{ if(info && (info.switched || info.mode)) refreshCard(); });

Object.assign(card, {open:openCard, close:closeCard, refresh:refreshCard, refreshPerks, renderPool:renderCardPool, perkSection, get hero(){ return cardHero; }});
ui.card = card;
})();
