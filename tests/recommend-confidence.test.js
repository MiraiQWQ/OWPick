'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load,plain}=require('./load');
const live=require('../data.json');
function env(pool){
  const e=load({cfg:{slots:5,role:'all',fill:false,excl:true,pool:pool||[],poolOnly:!!pool,rankLo:null,tierOn:false,mapOn:false,synOn:false,styleOn:false,famOn:false}});
  e.OW.data.useData({...live,patches:{}},'test');
  e.run('ui/render.js');return e;
}
function mock({OW},get){
  OW.review.pair=(a,b)=>{
    const item=get(a,b);
    if(!item)return {ev:null,me:null,review:null,experience:0,mechanic:0,stat:0,score:0,clear:false};
    const [score,state,clear=false]=item;
    return {ev:null,me:null,review:{state,score,tier:2,label:state.startsWith('single')?'单站参考':'两站一致'},experience:score,mechanic:0,stat:0,score,clear,strength:'较强克制'};
  };
}
test('阵容适配独立于明确克制；高分但低覆盖不抢首选',()=>{
  const e=env(['ashe','pharah','cassidy']), {OW,setLineup}=e,R=OW.recommend;
  setLineup({ally:['ashe'],enemy:['ana','genji','tracer','mercy','lucio'],me:0});
  mock(e,(a,b)=>a==='ashe'?[-2,'bad']:a==='cassidy'&&b==='ana'?[2,'good',true]:a==='pharah'&&['ana','genji','tracer'].includes(b)?[2,'singleGood']:null);
  const rec=R.recList(),plan=R.swapPlan(rec.ctx),ov=R.deskSummary(3);
  assert.deepEqual(plain(rec.rows.map(r=>r.h.id)),['cassidy']);
  assert.deepEqual(plain(rec.fitRows.map(r=>r.h.id)),['pharah']);
  assert.equal(plan.best.h.id,'cassidy');
  assert.equal(plan.bestType,'clear');
  assert.equal(rec.fitRows[0].confidence,'低');
  assert.match(OW.ui.recRowsHtml(rec),/阵容适配 · 非明确克制/);
  assert.equal(ov.fitPicks[0].cn,OW.data.H.pharah.cn);
  mock(e,(a,b)=>a==='ashe'?[-2,'bad']:a==='cassidy'&&b==='ana'?[2,'good',true]:a==='pharah'?[2,'singleGood']:null);
  const p=R.swapPlan(R.recCtx());
  assert.equal(p.best.h.id,'pharah');assert.equal(p.bestType,'fit');
  assert.match(R.deskSummary(3).swap.text,/阵容适配.*非明确克制/);
  OW.cfg.pool=['ashe','pharah'];
  const onlyFit=R.recList();assert.equal(onlyFit.rows.length,0);
  assert.match(OW.ui.recRowsHtml(onlyFit),/阵容适配/);
  assert.doesNotMatch(OW.ui.recRowsHtml(onlyFit),/这个位置没有可推荐的英雄|英雄池里没有这个位置/);
});
test('严格英雄池可提示缓解劣势，但只有双方有方向的共同证据才算改善',()=>{
  const e=env(['ashe','soldier-76']),{OW,setLineup}=e,R=OW.recommend;
  setLineup({ally:['ashe'],enemy:['winston','tracer','genji','mercy','lucio'],me:0});
  mock(e,(a,b)=>a==='ashe'?[-2,'bad']:a==='soldier-76'?[-.5,'singleBad']:null);
  const r=R.recList(),p=R.swapPlan(r.ctx);
  assert.equal(r.rows.length,0);assert.equal(r.fitRows.length,0);
  assert.equal(p.bestType,'fallback');assert.equal(p.best.h.id,'soldier-76');
  assert.match(OW.ui.swapHtml(p),/缓解劣势.*非明确克制/);
  assert.match(R.deskSummary().swap.text,/缓解劣势.*非明确克制/);
  mock(e,(a,b)=>a==='ashe'?[-2,'bad']:null);
  assert.equal(R.swapPlan(R.recCtx()).best,undefined);
  assert.equal(R.evalHero('soldier-76',R.recCtx()).unknown.length,5);
  OW.cfg.pool=[];assert.equal(R.swapPlan(R.recCtx()).best,undefined);
});
test('部分识别标明未覆盖对手、未知证据不假装中立',()=>{
  const e=env(['ashe','cassidy']),{OW,setLineup}=e,R=OW.recommend;
  setLineup({ally:['ashe'],enemy:['tracer','genji'],me:0});
  mock(e,(a,b)=>a==='ashe'?[-2,'bad']:a==='cassidy'&&b==='tracer'?[2,'good',true]:null);
  const r=R.evalHero('cassidy',R.recCtx());
  assert.equal(r.coverage,.5);assert.deepEqual(plain(r.unknown),['genji']);
  assert.match(OW.ui.reasonChips(r),/未确认/);
  assert.match(R.deskSummary().swap.text,/仅识别 2\/5/);
});
