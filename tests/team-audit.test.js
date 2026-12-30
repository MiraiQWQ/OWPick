'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load,plain}=require('./load');
const data=require('../data.json');
function setup(map,ally,enemy,me){
  const {OW,setLineup,run}=load({cfg:{slots:ally.length,map,rankLo:null}});
  OW.data.useData({...data,patches:{}},'test');setLineup({ally,enemy,me,n:ally.length});run('ui/render.js');return {OW,R:OW.recommend,D:OW.data};
}
test('whole team priority counts multiple teammates, weight sum unchanged',()=>{
  const {OW,R}=setup('circuit-royal',['sigma','cassidy','soldier-76','mercy','ana'],['sigma','widowmaker','ashe','zenyatta','baptiste'],3);
  const ctx=R.recCtx();assert.equal(ctx.matrix.possible,25);const v=ctx.matrix.byEnemy.widowmaker;
  assert.ok(v.priority>1&&v.priority<=1.25);assert.ok(v.hits.length>=2);
  const base=ctx.enemies.reduce((s,e)=>s+R.roleWeightFor('kiriko',e),0);
  const total=ctx.enemies.reduce((s,e)=>s+R.teamWeight('kiriko',e,ctx),0);
  assert.ok(Math.abs(base-total)<1e-8);
  OW.cfg.teamAudit=false;assert.equal(R.recCtx().matrix,null);
});
test('risk gate keeps close attackers into two close threats out of primary list',()=>{
  const {R}=setup('lijiang-tower',['dva','sojourn','tracer','kiriko','lucio'],['zarya','symmetra','mei','ana','lucio'],0);
  let ctx=R.recCtx(),r=R.evalHero('winston',ctx);assert.ok(r.risks.some(x=>x.type==='entry'));
  const list=R.recList();assert.ok(!list.rows.some(x=>x.h.id==='winston')&&!list.fitRows.some(x=>x.h.id==='winston'));
  assert.ok(list.riskRows.some(x=>x.h.id==='winston'));assert.notEqual(R.swapPlan(ctx).best?.h.id,'winston');
  assert.ok(R.deskSummary(10).riskPicks.some(x=>x.cn===r.h.cn));
});
test('support change on long ranged composition is conditional, not automatic',()=>{
  const {OW,R}=setup('havana',['sigma','ashe','soldier-76','baptiste','zenyatta'],['sigma','widowmaker','hanzo','ana','mercy'],3);
  const r=R.evalHero('lucio',R.recCtx());assert.ok(r.risks.some(x=>x.type==='sustain')&&r.risks.some(x=>x.type==='range'));
  assert.notEqual(R.swapPlan(R.recCtx()).best?.h.id,'lucio');
  const rec=R.recList();assert.ok(rec.riskRows.some(x=>x.h.id==='lucio'));assert.match(OW.ui.recRowsHtml(rec),/战术风险备选/);
});
test('support Sombra rework suspends old tank counter without overwriting empirical source',()=>{
  const {OW,D,R}=setup('lijiang-tower',['winston','hanzo','genji','juno','mercy'],['mauga','bastion','hudson','sombra','brigitte'],4);
  const ev=D.counterEvidence('sombra','mauga'),p=OW.review.pair('sombra','mauga'),q=OW.review.pair('mauga','sombra');
  assert.equal(OW.review.status('sombra','mauga'),'stale');assert.ok(p.staleReason);
  assert.equal(p.experience,0);assert.equal(p.clear,false);assert.deepEqual(p.ev,ev);assert.ok(Math.abs(p.score+q.score)<1e-8);
  const row=R.evalHero('sombra',R.recCtx());assert.ok(row.risks.some(x=>x.type==='rework'));assert.notEqual(R.swapPlan(R.recCtx()).best?.h.id,'sombra');
});
