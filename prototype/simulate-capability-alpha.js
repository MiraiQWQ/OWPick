/* 100 个完整阵容的离线对照。只比较推荐文本/约束，不模拟真实输赢。 */
'use strict';
const {load}=require('../tests/load');
const {evaluateCurrent}=require('../core/capability/legacy-evidence-adapter');
const {cards}=require('../core/capability/hero-capabilities');
const data=require('../data.json');
const byRole=Object.fromEntries(['tank','damage','support'].map(role=>[role,Object.values(cards).filter(c=>c.role===role).map(c=>c.id)]));
let seed=3012026;
const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);};
const draw=(a,n)=>{const p=a.slice(),out=[];while(n--)out.push(p.splice(rnd(p.length),1)[0]);return out;};
const maps=[['havana','long'],['lijiang-tower','close'],['watchpoint-gibraltar','vertical'],['ilios','unknown']];
const all=[];
for(let i=0;i<100;i++){
 const t=i<80?1:2,n=t+4,make=()=>[...draw(byRole.tank,t),...draw(byRole.damage,2),...draw(byRole.support,2)];
 const ally=make(),enemy=make(),me=rnd(n),[map,terrain]=maps[rnd(maps.length)],rank=[1,3,5,7][rnd(4)];
 const env=load({cfg:{slots:n,rankLo:rank,rankHi:rank,map,poolOnly:false}});
 env.OW.data.useData(data,'alpha-fixture');env.setLineup({ally,enemy,me,n});
 const r=evaluateCurrent(env.OW,{map:terrain});
 all.push({case:i+1,mode:n+'v'+n,rank,map,terrain,ally,enemy,me,old:r.legacy?.recommended||null,decision:r.decision||r.status,directions:r.directions||[],tradeoffs:r.tradeoffs||[],
  rows:(r.rows||[]).slice(0,3).map(x=>({id:x.candidate,kind:x.kind,improved:x.improved.map(z=>z.label),lost:x.lost.map(z=>z.label),conditions:x.conditions,evidence:x.evidence?.kind||'unknown',text:x.text}))});
}
process.stdout.write(JSON.stringify(all,null,2)+'\n');
