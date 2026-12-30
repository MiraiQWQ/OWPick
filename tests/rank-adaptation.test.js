'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');
const snapshot=require('./fixtures/review-regression.json');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function setup(){
  const env=load({cfg:{slots:5,role:'all',fill:false,excl:false,tierOn:true,synOn:false,mapOn:false,styleOn:false,famOn:false,rankLo:null}});
  const ranks=['bronze','silver','gold','platinum','emerald','diamond','master','grandmaster'];
  const h={ashe:ranks.map((_,i)=>[i<4?47:i<6?50:54,9]),pharah:ranks.map(()=>[51,9])};
  env.OW.data.useData({...snapshot,patches:{},rankStats:{src:'synthetic',ranks,h}},'fixture');
  env.run('ui/render.js');
  return env;
}
test('段位权重逐档、区间等权、反向对称、不修改实测数据',()=>{
  const {OW}=setup(), D=OW.data,R=OW.review;
  const baseline=R.pair('ashe','pharah'), ev=D.counterEvidence('ashe','pharah');
  assert.ok(baseline.experience>0);
  for(const [a,b,w] of [[0,3,1],[4,5,.75],[6,7,.5],[3,6,.75],[0,7,.8125],[7,4,.625]]){
    D.setRank(a,b);
    near(D.rankCounterWeight(),w);
    const p=R.pair('ashe','pharah'), q=R.pair('pharah','ashe');
    near(p.stat,baseline.stat*w); near(p.experience,baseline.experience); near(p.score,-q.score);
    assert.equal(p.clear,baseline.clear);
    assert.deepEqual(D.counterEvidence('ashe','pharah'),ev);
  }
  D.setRank(null); assert.deepEqual(R.pair('ashe','pharah'),baseline);
});
test('每位候选的适配分仅加一次；关强度开关、缺数据、6v6保持约束',()=>{
  const {OW,setLineup}=setup(), D=OW.data,R=OW.recommend;
  setLineup({ally:['ashe'],enemy:['mercy','pharah'],me:0});
  for(const [lo,hi,boost] of [[0,3,-.25],[4,5,0],[6,7,.25]]){
    D.setRank(lo,hi);
    const row=R.evalHero('ashe',R.recCtx());
    near(row.rankBoost,boost);near(row.contextScore,boost);near(row.contextRaw,0);
    assert.ok(Math.abs(row.contextScore)<=.45);
    near(R.evalHero('zarya',R.recCtx()).rankBoost,0);
    assert.equal(R.evalHero('zarya',R.recCtx()).st,null);
    OW.cfg.tierOn=false; near(R.evalHero('ashe',R.recCtx()).rankBoost,0); OW.cfg.tierOn=true;
  }
  OW.cfg.slots=6;
  assert.equal(D.rankCounterWeight(),1);
  const before=OW.review.pair('ashe','pharah');
  const row=R.evalHero('ashe',R.recCtx());
  assert.equal(row.rankAdjusted,false);
  D.setRank(null);assert.deepEqual(OW.review.pair('ashe','pharah'),before);
});
test('所有对位在不同段位保留正反对称及明确克制门槛',()=>{
  const {OW}=setup(), D=OW.data,R=OW.review;
  const baseline=new Map();
  for(const a of D.HEROES)for(const b of D.HEROES)if(a.id!==b.id) baseline.set(a.id+'|'+b.id,R.pair(a.id,b.id));
  for(const rank of [0,5,7]){
    D.setRank(rank);
    for(const a of D.HEROES)for(const b of D.HEROES)if(a.id!==b.id){
      const p=R.pair(a.id,b.id),q=R.pair(b.id,a.id),prev=baseline.get(a.id+'|'+b.id);
      if(p.score!==null)near(p.score,-q.score);
      if(p.clear) assert.ok(prev.clear);
      if(p.ev?.kind==='mixed')near(p.stat,0);
      near(p.stat,prev.stat*D.rankCounterWeight());
    }
  }
});
test('主界面、悬浮窗、换人及逐个应对共用段位调整后分数；开局保留原逻辑',()=>{
  const {OW,setLineup}=setup(), D=OW.data,R=OW.recommend;
  D.setRank(7);
  setLineup({ally:['ashe'],enemy:['pharah'],me:0});
  const res=R.recList(), overlay=R.deskSummary(55), swap=R.swapPlan(res.ctx);
  const row=res.rows.find(r=>r.h.id==='ashe');
  assert.ok(row);
  near(row.score,swap.cur.score);
  near(overlay.picks.find(p=>p.cn===row.h.cn).score,+row.score.toFixed(1));
  for(const [id,score] of R.threats(res.enemies,res.cands).list[0].best)near(score,OW.review.pair(id,'pharah').score);
  assert.match(overlay.rankAdjustment,/50%.*非分段位实测/);
  assert.match(R.recSubText(res),/50%.*非分段位实测/);
  assert.match(OW.ui.reasonChips(row),/段位适配/);
  const win=R.matchup().win;
  const orig=OW.review.pair;
  OW.review.pair=()=>{throw new Error('克制经验不参与粗估胜率')};
  near(R.matchup().win,win);OW.review.pair=orig;
  setLineup({ally:['ashe'],enemy:[],me:0});
  OW.session.state.enemy.forEach(s=>s.unknown=true);
  const opening=R.evalHero('ashe',R.recCtx());
  assert.equal(opening.rankAdjusted,false);
  assert.equal(opening.rankBoost,0);
});
