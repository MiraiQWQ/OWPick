'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');
const live=require('../data.json');
function setup(cfg={}){const e=load({cfg:{slots:5,rankLo:null,mapOn:true,...cfg}});e.OW.data.useData({...live,patches:{}},'test');return e;}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
test('role relevance normalized to old full-team scale; 6v6 and switch fall back',()=>{
  const {OW}=setup(),R=OW.recommend;
  for(const a of ['dva','ashe','ana'])near(['zarya','tracer','genji','kiriko','lucio'].reduce((s,b)=>s+R.roleWeightFor(a,b),0),5.5);
  assert.ok(R.roleWeightFor('dva','zarya')>R.roleWeightFor('dva','tracer'));
  assert.ok(R.roleWeightFor('ashe','tracer')>R.roleWeightFor('ashe','zarya'));
  assert.ok(R.roleWeightFor('ana','tracer')>R.roleWeightFor('ana','kiriko'));
  OW.cfg.slots=6;near(R.roleWeightFor('ashe','zarya'),1.2);
  OW.cfg.slots=5;OW.cfg.roleWeighting=false;near(R.roleWeightFor('ashe','zarya'),1.5);
});
test('derived weapon interaction is conditional, symmetric, not an extra hard-counter vote',()=>{
  const {OW}=setup(),D=OW.data,R=OW.review;
  const a=D.mechanicalEvidence('winston','dva'),b=D.mechanicalEvidence('dva','winston');
  assert.ok(a&&a.derived&&!a.corroborates);near(a.score,-b.score);
  assert.equal(D.mechanicalEvidence('sombra','wrecking-ball'),null);
  const old=R.pair('winston','dva');assert.equal(old.clear,false);
  D.useData({...D.DATA,info:{},patches:{}},'no descriptions');
  assert.equal(D.mechanicalEvidence('winston','dva'),null);
});
test('map condition reduces only situational experience and is reversible; raw statistics unchanged',()=>{
  const {OW}=setup(),D=OW.data,R=OW.review;
  D.setMap('kings-row');const p=R.pair('lucio','widowmaker'),raw=D.counterEvidence('lucio','widowmaker');
  D.setMap('circuit-royal');const q=R.pair('lucio','widowmaker');
  near(q.experience,p.experience*.65);near(q.stat,p.stat);
  assert.ok(q.condition);assert.equal(q.clear,false);assert.deepEqual(D.counterEvidence('lucio','widowmaker'),raw);
  near(q.score,-R.pair('widowmaker','lucio').score);
  OW.cfg.mapConditions=false;near(R.pair('lucio','widowmaker').score,p.score);
});
test('rank map only replaces baseline for fresh complete selected rank and 5v5, preserves fallback',()=>{
  const {OW}=setup(),D=OW.data;
  const now=new Date().toISOString(),period='2026-12-29';
  const row={period,updatedAt:now,h:{ashe:[3,4,3]}};
  const data={...D.DATA,patches:{ashe:[{d:period,k:'balance',m:'5v5',g:[]}]},rankMapStats:{period,maps:{'circuit-royal':{'7':row}}}};
  assert.equal(D.useData(data,'fixture'),true);D.setMap('circuit-royal');
  const fallback=D.mapBonus('ashe');D.setRank(7);near(D.mapBonus('ashe'),2);
  assert.equal(D.mapBonusDetail('ashe').ranked,true);
  D.setRank(6,7);near(D.mapBonus('ashe'),fallback);
  D.setRank(7);OW.cfg.slots=6;near(D.mapBonus('ashe'),fallback);
  OW.cfg.slots=5;D.useData({...data,patches:{ashe:[{d:'2026-12-30',k:'balance',m:'5v5',g:[]}]}},'new patch');
  near(D.mapBonus('ashe'),fallback);
});
