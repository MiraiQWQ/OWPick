'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./load.js');
const data=require('../data.json');
const {evaluateCurrent,oldEvidence}=require('../core/capability/legacy-evidence-adapter');
const fixture={ally:['winston','ashe','tracer','ana','mercy'],enemy:['dva','pharah','echo','kiriko','lucio'],me:1,n:5};
function setup(cfg={}){
 const env=load({cfg:{slots:5,rankLo:5,rankHi:5,map:'havana',poolOnly:false,...cfg}});
 env.OW.data.useData({...data},'fixture-current');
 env.setLineup(fixture);
 return env;
}
test('real old data is bridged with rank/map/role metadata and exact unmodified score',()=>{
 const {OW}=setup();const before=JSON.stringify(OW.cfg),dataBefore=JSON.stringify(OW.data.DATA);
 const result=evaluateCurrent(OW,{map:'long'});
 assert.equal(result.status,'ok');assert.ok(result.rows.length>0);
 const ctx=OW.recommend.recCtx();
 for(const row of result.rows){const legacy=OW.recommend.evalHero(row.candidate,ctx);const e=result.evidence[row.candidate];
  assert.equal(result.statScore[row.candidate],legacy.score);
  assert.equal(e.coverage,legacy.coverage);assert.equal(e.rankAdjusted,legacy.rankAdjusted);
  assert.equal(e.mode,5);assert.deepEqual(JSON.parse(JSON.stringify(e.targets)),JSON.parse(JSON.stringify(legacy.targets)));
  if(row.kind==='candidate')assert.equal(row.lost.length,0);
 }
 assert.equal(JSON.stringify(OW.cfg),before);assert.equal(JSON.stringify(OW.data.DATA),dataBefore);
});
test('existing strict pool: empty stays empty; manual pool remains restricted',()=>{
 let {OW}=setup({poolOnly:true,pool:[]});let r=evaluateCurrent(OW);assert.equal(r.status,'empty');
 ({OW}=setup({poolOnly:true,pool:['cassidy','soldier-76']}));r=evaluateCurrent(OW);
 assert.ok(r.rows.every(x=>['cassidy','soldier-76'].includes(x.candidate)));
});
test('opening and unknown own role keep existing logic, no fabricated match',()=>{
 const x=setup();x.setLineup({...fixture,enemy:[]});assert.equal(evaluateCurrent(x.OW).status,'opening');
 x.setLineup({...fixture,me:-1});assert.equal(evaluateCurrent(x.OW).status,'unidentified');
});
test('data conflicts and stale records remain visible',()=>{
 const {OW}=setup();const e=oldEvidence(OW,{h:{id:'ashe'},evidenceBy:{mercy:{}},partEvidence:{mercy:{rawConflict:true}},reviews:{mercy:{conflict:true}},staleReasons:{mercy:'待补丁复核'},coverage:.8,targets:['mercy'],negative:[],risks:[{text:'旧阵容提示'}]});
 assert.equal(e.kind,'conflict');assert.deepEqual(e.conflicted,['mercy']);assert.deepEqual(e.stale,['mercy']);assert.deepEqual(e.risks,['旧阵容提示']);
});

test('standard maps in data.json resolve to explicit terrain profiles instead of unknown',()=>{
 const {mapContext}=require('../core/capability/legacy-evidence-adapter');
 const known=data.maps.filter(m=>mapContext({data:{curMap:()=>({id:m.id})}}).terrain!=='unknown');
 assert.ok(known.length>=29,`expected >=29 mapped terrains, got ${known.length}`);
 assert.equal(mapContext({data:{curMap:()=>({id:'route-66'})}}).terrain,'long');
 assert.equal(mapContext({data:{curMap:()=>({id:'hollywood'})}}).terrain,'vertical');
 assert.equal(mapContext({data:{curMap:()=>({id:'new-queen-street'})}}).terrain,'vertical');
 assert.equal(mapContext({data:{curMap:()=>({id:'busan'})}}).terrain,'close');
 assert.equal(mapContext({data:{curMap:()=>({id:'aatlis'})}}).terrain,'close');
});
