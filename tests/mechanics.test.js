'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load');
const cfg={slots:5,role:'all',excl:false,fill:false,synOn:false,tierOn:false,styleOn:false,famOn:false,mapOn:false,pool:[],poolNo:[],poolOnly:false,openOn:false};
function make({values=[],patches={}}={}){
  const heroes=['zarya','dva','genji','symmetra','ashe','mercy','winston','pharah','ana','roadhog','kiriko','mei','widowmaker','tracer'].map(id=>({id,en:id,cn:id,role:['zarya','dva','winston','roadhog'].includes(id)?'tank':['ana','mercy','kiriko'].includes(id)?'support':'damage'}));
  const i=id=>heroes.findIndex(h=>h.id===id), matrix=heroes.map(()=>heroes.map(()=>null));
  values.forEach(([a,b,v])=>{matrix[i(a)][i(b)]=v;matrix[i(b)][i(a)]=-v;});
  const env=load({cfg});env.OW.data.useData({heroes,matrix,patches,updated:'2026-12-29'},'test');
  return {...env,D:env.OW.data,R:env.OW.recommend};
}
test('mechanics: Zarya beam defeats D.Va matrix, but cannot assert a universal hard counter',()=>{
  const {D}=make();
  const e=D.mechanicalEvidence('zarya','dva'), reverse=D.mechanicalEvidence('dva','zarya');
  assert.equal(e.kind,'技能交互'); assert.match(e.reason,/光束/); assert.match(e.reason,/射程/);
  assert.equal(e.score,-reverse.score); assert.equal(D.M('zarya','dva'),null);assert.equal(D.counterEvidence('zarya','dva'),null);
});
test('mechanics: no traditional rule invented for Mercy vs Ashe, and raw contradictory stats remain visible',()=>{
  const {D,R,setLineup}=make({values:[['mercy','ashe',2.7],['dva','zarya',4]]});
  assert.equal(D.mechanicalEvidence('mercy','ashe'),null);assert.equal(D.mechanicalEvidence('ashe','mercy'),null);
  assert.equal(D.counterEvidence('mercy','ashe').raw,2.7);assert.equal(D.counterEvidence('mercy','ashe').kind,'mixed');
  setLineup({enemy:['dva']});
  const row=R.evalHero('zarya',R.recCtx());
  assert.equal(row.counter,-6);assert.ok(row.score>-6 && row.score<0);
  assert.equal(row.partEvidence.dva.raw,-4);assert.equal(row.statKnown,1);assert.equal(row.known,1);
});
test('mechanics only: recommendations display explicit qualitative evidence without creating stats',()=>{
  const {D,R,setLineup}=make();
  setLineup({ally:['zarya'],enemy:['dva'],me:0});
  const row=R.evalHero('zarya',R.recCtx()), p=plain(R.deskSummary(8)).picks.find(p=>p.cn==='zarya');
  assert.equal(row.statKnown,0);assert.equal(row.counter,0);assert.equal(row.parts.length,0);assert.ok(row.mechanic>0);
  assert.equal(row.known,1);assert.ok(p.mechanicOnly);assert.equal(p.mechanics[0].kind,'技能交互');
  assert.equal(D.counterEvidence('zarya','dva'),null);
  assert.equal(R.matchup().win,50,'mechanical weights never used as calibrated win percentage');
});
test('mechanical score cap and future balance patch suspend the pair without fabricating a fallback',()=>{
  const {D,R,setLineup}=make({patches:{dva:[{p:'test',d:'2027-01-01',m:'5v5',k:'balance',g:[]}]}});
  assert.equal(D.mechanicalEvidence('zarya','dva').stale,true);assert.equal(D.mechanicalEvidence('zarya','dva').score,0);
  setLineup({enemy:['genji','genji','genji','genji','genji']});
  const row=R.evalHero('zarya',R.recCtx());assert.equal(row.mechanic,3);
  setLineup({enemy:['dva']});
  assert.equal(R.evalHero('zarya',R.recCtx()).known,0);
});
