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
