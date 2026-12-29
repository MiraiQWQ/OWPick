'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');
const data=require('../data.json');
function fixture(){
  const env=load({cfg:{slots:5,role:'all',fill:false,excl:false}});
  env.OW.data.useData({...data,patches:{}},'fixture');
  env.run('ui/render.js');
  return env;
}
test('55 人双向核对结果完整、互逆，英雄卡覆盖其余所有对手',()=>{
  const {OW}=fixture(), counts={good:0,bad:0,singleGood:0,singleBad:0,unknown:0,split:0};
  const inverse={good:'bad',bad:'good',singleGood:'singleBad',singleBad:'singleGood',split:'split',unknown:'unknown'};
  const ids=data.heroes.map(h=>h.id);
  assert.equal(ids.length,55);
  for(const a of ids){
    const html=OW.ui.reviewHtml(a);
    const shown=[...html.matchAll(/data-hero="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(shown.sort(),ids.filter(id=>id!==a).sort());
    for(const b of ids) if(a!==b){
      const state=OW.review.status(a,b);
      counts[state]++;
      assert.equal(OW.review.status(b,a),inverse[state]);
    }
  }
  assert.deepEqual(counts,{good:267,bad:267,singleGood:734,singleBad:734,split:74,unknown:894});
  assert.equal(OW.review.status('hudson','dva'),'unknown');
  assert.equal(OW.review.status('dva','baptiste'),'split');
});
test('宗师跨模式只显示经验方向，分歧不加入推荐理由，保持原始对位',()=>{
  const {OW,setLineup}=fixture();
  for(const n of [5,6]){
    OW.cfg.slots=n;
    setLineup({enemy:['baptiste','echo'],n});
    const before=OW.data.counterEvidence('dva','echo');
    OW.data.setRank(7);
    const result=OW.recommend.recList();
    const advice=OW.recommend.rankAdvice(result.rows);
    const name=id=>OW.data.H[id].cn;
    const match=t=>t.hero===name('dva')&&t.enemy===name('baptiste');
    assert.ok(advice.disagreements.some(match));
    assert.ok(!advice.tips.some(match));
    assert.ok(advice.tips.some(t=>t.hero===name('dva')&&t.enemy===name('echo')));
    assert.deepEqual(OW.data.counterEvidence('dva','echo'),before);
    assert.match(OW.ui.recRowsHtml(result),/两站有分歧/);
    OW.data.setRank(null);
  }
});

test('单站权重减半，逆统计再折半，机制不重复计分',()=>{
  const {OW}=fixture(), R=OW.review;
  const ev={raw:2,score:2};
  assert.equal(R.assess('dva','echo',ev).score,.4);
  assert.equal(R.assess('ashe','mercy',ev).score,.2);
  assert.equal(R.assess('ashe','mercy',{raw:-2,score:-.7}).score,.1);
  assert.equal(R.assess('mercy','ashe',ev).score,-.1);
  assert.equal(R.assess('zarya','dva',ev).score,0);
  assert.equal(R.assess('zarya','mercy',ev),null);
  const split=R.assess('dva','baptiste',ev,{direction:-1,reason:'条件'});
  assert.equal(split.score,0);
  assert.match(split.reason,/统计偏向本方.*机制偏向对手/);
});
test('经验只影响推荐与换人评分，缺少方向时只用原有统计',()=>{
  const {OW,setLineup}=fixture();
  setLineup({enemy:['mercy'],ally:['ashe'],me:0});
  const R=OW.recommend,ctx=R.recCtx();
  const row=R.evalHero('ashe',ctx), win=R.matchup().win;
  assert.equal(row.experience,.1);
  assert.equal(R.evalHero('zarya',ctx).experience,0);
  assert.equal(row.partEvidence.mercy.kind,'mixed');
  OW.review.assess=()=>null;
  assert.ok(Math.abs(row.score-R.evalHero('ashe',ctx).score-.1)<1e-8);
  assert.equal(R.matchup().win,win);
});
