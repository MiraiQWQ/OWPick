/* Export OWPick's own capability database and source review queue. No network, no hand-authored pairwise matrix. */
'use strict';
const {cards}=require('../core/capability/hero-capabilities');
const rows=Object.values(cards);
const latestData=require('../data.json');
const patches=latestData.patches||{};
const reviewQueue=rows.map(c=>{
 const reasons=[];
 if(c.status==='provisional')reasons.push('战术卡待核对');
 if(c.weapon.primary==='unknown')reasons.push('常规主攻击形态待核对');
 if(c.provenance.status!=='partial-field-audit')reasons.push('技能事实待补充');
 if(!c.parameters.length)reasons.push('未建立独立数值记录');
 const changed=(patches[c.id]||[]).filter(p=>typeof p.d==='string'&&p.d>c.provenance.auditDate).map(p=>({date:p.d,mode:p.m,changes:p.g?.map(g=>g[0])||[]}));
 if(changed.length)reasons.push('发现审查日期之后的新补丁');
 return {id:c.id,name:c.cn,source:c.provenance.officialPage,status:c.status,sourceStatus:c.provenance.status,note:c.note,reasons,changed};
}).filter(r=>r.reasons.length);
process.stdout.write(JSON.stringify({schema:2,version:'3.0.0-alpha.1',roster:rows.length,fieldAudited:rows.filter(c=>c.provenance.fieldEvidence.length).length,
 facts:rows.reduce((n,c)=>n+c.provenance.fieldEvidence.length,0),parameterObservations:rows.reduce((n,c)=>n+c.parameters.length,0),heroes:rows,reviewQueue},null,2)+'\n');
