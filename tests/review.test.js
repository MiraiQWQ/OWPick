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
  const {OW}=fixture(), counts={good:0,bad:0,unknown:0,split:0};
  const inverse={good:'bad',bad:'good',split:'split',unknown:'unknown'};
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
  assert.deepEqual(counts,{good:267,bad:267,split:74,unknown:2362});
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
