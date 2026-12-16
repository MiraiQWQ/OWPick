/* OWPick 共用界面 · 「我的标注」：用户自己改正格子时记下的头像（只存在这台电脑 / 这个浏览器里，和内置模型分开）。
   按英雄列出每个头像，可以单独删；内置模型很有把握认成别的英雄的，标红提示“可能点错了”。
   网页版的弹窗和桌面版的「我的标注」页共用 */
'use strict';
(function(){
const OW = window.OW;
const {esc, ROLE_ORDER} = OW.util;
const D = OW.data, H = D.H, V = OW.vision;
const ui = OW.ui = OW.ui || {};
const PSEUDO_CN = {_dead:'阵亡头像', _unknown:'“?”头像'};
const nameOf = id => H[id] ? H[id].cn : (PSEUDO_CN[id] || id);
const rank = id => { const h = H[id]; return h ? ROLE_ORDER.indexOf(h.role) : 9; };
const day = at => { const d = new Date(at); return `${d.getMonth()+1} 月 ${d.getDate()} 日`; };

/** 一句话概况 */
function mineSummary(){
  const s = V.tplStats();
  return s.own ? `${s.own} 个头像，${s.ownHeroes} 名英雄` : '还没有标注';
}
/** 按英雄分组的头像列表 */
function mineHtml(){
  const T = V.templates;
  if(!T.length) return '<p class="mine-empty">还没有标注。识别完点格子把英雄改对，那个头像就会记到这里，以后同一个头像会直接认出来（标「我的标注」）。</p>';
  const doubt = V.doubtful(), by = {};
  T.forEach(t=>(by[t.hero] = by[t.hero] || []).push(t));
  const heroes = Object.keys(by).sort((a,b)=>rank(a)-rank(b) || nameOf(a).localeCompare(nameOf(b), 'zh'));
  const nd = Object.keys(doubt).length;
  let html = nd ? `<p class="mine-warn">有 <b>${nd}</b> 个头像可能点错了（红框）：内置模型很有把握地认成了别的英雄。确实点错的点 × 删掉；没点错就不用管。</p>` : '';
  for(const id of heroes){
    const list = by[id].slice().sort((a,b)=>(b.at||0)-(a.at||0)), h = H[id];
    html += `<div class="mine-hero${h ? ' ' + h.role : ''}"><div class="mh"><b>${esc(nameOf(id))}</b><span class="n">${list.length} 个</span>`
      + `<button class="mine-delh" data-delhero="${esc(id)}" title="删掉这个英雄的全部标注">全部删掉</button></div><div class="mine-thumbs">`
      + list.map(t=>{
        const d = doubt[t.url], tip = (t.at ? `${day(t.at)}标的` : '以前标的') + (d ? `；内置模型认为是 ${nameOf(d)}` : '');
        return `<figure class="mine-t${d ? ' doubt' : ''}" title="${esc(tip)}"><img src="${esc(t.url)}" alt="${esc(nameOf(id))}">`
          + `<button data-del="${esc(t.url)}" aria-label="删掉这个头像" title="删掉这个头像">×</button>`
          + (d ? `<figcaption>像${esc(nameOf(d))}</figcaption>` : '') + '</figure>';
      }).join('') + '</div></div>';
  }
  return html;
}
/** 点 × 删一个、点「全部删掉」删一个英雄。删完核心会发 tpl 事件，页面收到后重画 */
function bindMine(el){
  el.addEventListener('click', e=>{
    const one = e.target.closest('[data-del]');
    if(one){ V.removeTemplate(one.dataset.del); return; }
    const all = e.target.closest('[data-delhero]');
    if(all){
      const id = all.dataset.delhero, n = V.templates.filter(t=>t.hero===id).length;
      if(confirm(`删掉 ${nameOf(id)} 的全部 ${n} 个标注吗？删掉后这个英雄只靠内置模型认，删了不能恢复（除非你导出过）。`)) V.removeHero(id);
    }
  });
}

Object.assign(ui, {mineSummary, mineHtml, bindMine});
})();
