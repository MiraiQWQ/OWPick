/* 3.0.0-alpha · 未接入正式界面的多方向解释组件。 */
'use strict';
(function(){
 const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const marks=m=>m.includes('up')||m.includes('down')?
  (m.includes('up')?'<span class="adv-marker" aria-label="优势">▲</span>':'')+
  (m.includes('down')?'<span class="dis-marker" aria-label="劣势">▼</span>':''):
  '<span class="unknown-marker" aria-label="暂无明确方向">—</span>';
 const label={candidate:'可尝试',conditional:'条件推荐',tradeoff:'权衡方案'};
 const evidenceLabel={supported:'旧证据支持',mixed:'部分证据',unknown:'证据不足',conflict:'数据有冲突'};
 function render(result){
  const ds=result.directions||[];
  const patchReview=result.patchReview?.length?'<div class="tac-line warn">新补丁待审核：'+esc(result.patchReview.join('、'))+'；相关对位暂按条件说明。</div>':'';
  const blocked=(result.blocked||[]).length?'<details class="tac-more tac-blocked"><summary><span class="dis-marker">▼</span> 高风险候选（不列为首选）</summary>'+result.blocked.map(x=>'<div class="tac-detail"><b>'+esc(x.heroName)+'</b>'+x.risks.map(v=>'<div class="dis-marker">'+esc(v.enemies.join('、'))+' · '+esc(v.reason)+'</div>').join('')+'</div>').join('')+'</details>':'';
  const tradeoffs=(result.tradeoffs||[]).length?'<details class="tac-more"><summary>有代价的备选（不作首选）</summary>'+result.tradeoffs.map(t=>'<div class="tac-detail"><b>'+esc(t.heroName)+'</b><div>改善：'+esc(t.gains.join('、'))+'</div><div>代价：'+esc(t.costs.join('、'))+'</div><div class="muted">'+esc((t.conditions||[]).join('；'))+'</div></div>').join('')+'</details>':'';
  const current=result.current,hold=current?'<div class="tac-card"><div class="tac-head"><strong>'+esc(current.heroName)+'</strong><span class="tac-status">暂不建议换人</span></div>'+
    ((current.holdReasons||[]).length?'<div class="tac-line">保留作用：'+esc(current.holdReasons.join('；'))+'</div>':'<div class="tac-line muted">尚无可靠证据说明换人能改善整队；并非当前对位均有优势。</div>')+
    '<div class="tac-enemies">'+(current.matchups||[]).map(x=>'<div class="tac-enemy"><span>'+esc(x.name)+'</span><span>'+marks(x.marker)+'</span></div>').join('')+'</div>'+
    ((current.currentRisk||[]).length?'<div class="tac-line warn">仍有风险：'+esc(current.currentRisk.join('；'))+'</div>':'')+'</div>':'';
  if(!ds.length)return patchReview+'<div class="tac-empty">'+esc(result.text||'没有足够明确的换人方向')+'</div>'+hold+tradeoffs+blocked;
  return patchReview+ds.map(d=>`<article class="tac-card">
   <div class="tac-head"><div><div class="tac-dir">${esc(d.title)}</div><strong class="tac-hero hname" data-hero="${esc(d.hero)}">${esc(d.heroName)}</strong></div><span class="tac-status ${esc(d.kind)}">${esc(label[d.kind]||'参考')}</span></div>
   <div class="tac-line"><span class="adv-marker">▲</span> 改善：${esc(d.gains.join('、'))}</div>
   ${d.costs.length?'<div class="tac-line"><span class="dis-marker">▼</span> 代价：'+esc(d.costs.join('、'))+'</div>':''}
   <div class="tac-enemies">${(d.matchups||[]).map(x=>`<div class="tac-enemy" title="${esc([...x.positive,...x.negative,...(x.potential||[]).map(p=>'条件：'+p.reason)].join('；')||'暂无明确方向')}"><span>${esc(x.name)}</span><span>${marks(x.marker)}</span></div>`).join('')}</div>
   <div class="tac-extra">${(d.effects||[]).filter(e=>e.origin==='enemy'||e.origin==='opportunity').map(e=>'<span class="tac-chip">'+esc(e.label)+(e.origin==='opportunity'?'（对方回应不足，需确认）':'：'+esc(e.affected.join('、')))+'</span>').join(' ')}</div>
   ${d.disadvantages?.length?'<div class="tac-line"><span class="dis-marker">▼</span> 不利对位：'+d.disadvantages.map(x=>esc(x.enemy)+'（'+esc(x.reasons[0])+'）').join('；')+'</div>':''}
   ${d.remaining?.length?'<div class="tac-line warn">仍待解决：'+esc(d.remaining.map(x=>x.label).join('、'))+'</div>':''}
   ${d.conditions?.length?'<div class="tac-line muted">'+esc(d.conditions.join('；'))+'</div>':''}
   <div class="tac-line muted">${esc(evidenceLabel[d.evidence]||'证据不足')} · ${esc(d.abilityNote||'')}</div>
   <details class="tac-more"><summary>逐个对位依据</summary>${(d.matchups||[]).map(x=>'<div class="tac-detail"><b>'+esc(x.name)+'</b> '+marks(x.marker)+x.positive.map(p=>'<div class="adv-marker">▲ '+esc(p)+'</div>').join('')+x.negative.map(p=>'<div class="dis-marker">▼ '+esc(p)+'</div>').join('')+(x.potential||[]).map(p=>'<div class="muted">条件性'+(p.direction==='up'?'优势':'威胁')+'：'+esc(p.reason+'；'+p.condition)+'</div>').join('')+(x.data&&x.data!=='unknown'&&x.data!=='mirror'?'<div class="muted">旧数据关联：'+esc(({advantage:'偏有利',disadvantage:'偏不利'})[x.data]||'未定')+(x.dataConflict?'（与机制冲突）':'')+'，不直接决定三角</div>':'')+(!x.positive.length&&!x.negative.length?'<div class="muted">暂无明确主导方向，不代表五五开</div>':'')+'</div>').join('')}</details>
   ${d.alternatives?.length?'<div class="tac-line muted">同方向备选：'+esc(d.alternatives.map(x=>x.heroName).join('、'))+'</div>':''}
  </article>`).join('')+tradeoffs+blocked;
 }
 const css=`.tac-card{background:#14243a;border:1px solid #314660;border-top:3px solid #f99e1a;margin-bottom:14px;padding:14px 18px;border-radius:5px}.tac-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.tac-dir{color:#9fb3cd;font-size:13px}.tac-hero{font-size:22px}.tac-status{font-size:12px;border:1px solid #526881;padding:4px 8px;border-radius:4px;color:#ffd17a}.tac-status.candidate{color:#4fd18b}.tac-enemies{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:6px;margin:9px 0}.tac-enemy{display:flex;align-items:center;justify-content:space-between;background:#0c1728;padding:7px 8px;border:1px solid #2c405b;gap:4px;font-size:13px}.adv-marker{color:#4fd18b;font-weight:800}.dis-marker{color:#ff5468;font-weight:800}.unknown-marker{color:#91a3b9}.tac-line{font-size:13px;line-height:1.5;margin-top:6px}.tac-chip{display:inline-block;background:#223d53;color:#d7e7f5;font-size:12px;padding:3px 7px;margin:2px 3px 2px 0}.tac-more{margin-top:10px;border-top:1px solid #314660;padding-top:8px}.tac-more summary{cursor:pointer;color:#9fb3cd}.tac-detail{padding:8px 0;border-bottom:1px solid #314660;font-size:12px}.tac-detail div{font-weight:400}.tac-empty{color:#9fb3cd;padding:20px}`;
 if(typeof module!=='undefined')module.exports={render,css};
 if(typeof window!=='undefined')window.OWPickDirectionPreview={render,css};
})();
