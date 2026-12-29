'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load.js');
const heroes=[['ashe','damage','艾什'],['mercy','support','天使'],['lifeweaver','support','生命之梭'],['winston','tank','温斯顿'],['hanzo','damage','半藏']]
  .map(([id,role,cn])=>({id,role,cn,en:id}));
const ids=Object.fromEntries(heroes.map((h,i)=>[h.id,i]));
const empty=()=>heroes.map(()=>heroes.map(()=>null));
function make({enhanced=false, mode6=false}={}){
  const matrix=empty(),matrix6=empty(),m5=empty(),m6=empty();
  const pair=(mat,meta,a,b,v,detail)=>{mat[ids[a]][ids[b]]=v;mat[ids[b]][ids[a]]=-v;if(detail){meta[ids[a]][ids[b]]=detail;meta[ids[b]][ids[a]]=[100-detail[0],100-detail[1],detail[2]];}};
  pair(matrix,m5,'mercy','ashe',2.7,[8,55,2123]);
  pair(matrix,m5,'lifeweaver','ashe',6.1,[21,59,1857]);
  pair(matrix,m5,'winston','ashe',6.1,[62,55,1232]);
  pair(matrix,m5,'ashe','hanzo',4,[58,53,100]);
  pair(matrix,m5,'mercy','winston',-5,[12,45,400]);
  if(mode6) pair(matrix6,m6,'mercy','ashe',-4,[10,45,1000]);
  const data={heroes,matrix,updated:'2026-12-28'};
  if(mode6)data.matrix6=matrix6;
  if(enhanced)data.counterMeta={'5v5':m5,'6v6':mode6?m6:null};
  const env=load({cfg:{slots:mode6?6:5,role:'all',excl:false,fill:false,synOn:false,tierOn:false,styleOn:false,famOn:false,mapOn:false,pool:[],poolNo:[],poolOnly:false,openOn:false}});
  env.OW.data.useData(data,'test');return {...env,D:env.OW.data,R:env.OW.recommend};
}
test('legacy data: no false direct fear of Mercy or Lifeweaver; raw score unchanged',()=>{
  const {D,R,setLineup}=make();
  assert.equal(D.M('ashe','mercy'),-2.7);
  assert.equal(D.recM('ashe','mercy'),0);
  assert.equal(D.counterEvidence('ashe','mercy').kind,'mixed');
  assert.equal(D.counterEvidence('ashe','lifeweaver').kind,'mixed');
  assert.equal(D.recM('winston','mercy'),5,'do not penalize genuine pressure against utility heroes');
  setLineup({ally:['ashe'],enemy:['mercy'],me:0});
  const s=plain(R.deskSummary(5)), p=s.picks.find(p=>p.cn==='艾什');
  assert.ok(p && p.bad.length===0 && p.statsBad.length===0 && p.mixed[0].startsWith('天使'));
});
test('enhanced data: duel opponent share 8% vs raw counter +2.7 is a mixed signal, not a duel counter',()=>{
  const {D,R,setLineup}=make({enhanced:true});
  const e=D.counterEvidence('mercy','ashe'), inv=D.counterEvidence('ashe','mercy');
  assert.equal(e.kind,'mixed');assert.equal(e.raw,2.7);assert.equal(e.duel,8);assert.equal(e.team,55);assert.equal(e.n,2123);
  assert.equal(inv.duel,92);assert.equal(inv.team,45);assert.equal(inv.raw,-2.7);
  assert.equal(e.score+inv.score,0); assert.equal(e.score,0);
  const real=D.counterEvidence('winston','ashe');assert.equal(real.kind,'duel');assert.equal(real.score,6.1);
  const low=D.counterEvidence('ashe','hanzo');assert.equal(low.kind,'unclear');assert.equal(low.score,2);
  setLineup({ally:['ashe'],enemy:['mercy','winston'],me:0});
  const row=R.evalHero('ashe',R.recCtx()); assert.ok(Math.abs(row.counter+.375)<1e-9); assert.ok(R.evalHero('ashe',{...R.recCtx(),enemies:['mercy']}).score>0);
  assert.equal(row.partEvidence.mercy.kind,'mixed');
});
test('6v6 evidence stays aligned to selected matrix, missing pair falls back to 5v5',()=>{
  const {D}=make({enhanced:true,mode6:true});
  const six=D.counterEvidence('ashe','mercy'), fallback=D.counterEvidence('winston','ashe');
  assert.equal(six.mode,'6v6');assert.equal(six.raw,4);assert.equal(six.duel,90);assert.equal(six.kind,'duel');
  assert.equal(fallback.mode,'5v5');assert.equal(fallback.duel,62);
});
test('legacy unknown sample non-utility pair remains statistically informative, but not direct',()=>{
  const {D}=make();const e=D.counterEvidence('winston','ashe');assert.equal(e.kind,'stat');assert.equal(e.raw,e.score);assert.equal(e.duel,null);
});
