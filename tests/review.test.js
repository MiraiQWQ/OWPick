'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');
// 固定回归样本：不得随每日抓取变化。真实数据独立检查不随日期改变的性质。
const data=require('./fixtures/review-regression.json');
const live=require('../data.json');
function fixture(snapshot=data){
  const env=load({cfg:{slots:5,roleWeighting:false,role:'all',fill:false,excl:false}});
  env.OW.data.useData(snapshot===data?{...snapshot,patches:{}}:snapshot,'fixture');
  env.run('ui/render.js');
  return env;
}
test('55 人双向核对结果完整、互逆',()=>{
  const {OW}=fixture(), counts={good:0,bad:0,singleGood:0,singleBad:0,unknown:0,split:0};
  const inverse={good:'bad',bad:'good',singleGood:'singleBad',singleBad:'singleGood',split:'split',unknown:'unknown'};
  const ids=data.heroes.map(h=>h.id);
  assert.equal(ids.length,55);
  for(const a of ids){
    for(const b of ids) if(a!==b){
      const state=OW.review.status(a,b);
      counts[state]++;
      assert.equal(OW.review.status(b,a),inverse[state]);
    }
  }
  assert.deepEqual(counts,{good:220,bad:220,singleGood:443,singleBad:443,split:22,unknown:1622});
  assert.equal(OW.review.status('hudson','dva'),'unknown');
  assert.equal(OW.review.status('tracer','mercy'),'split');
});
test('强度独立于来源数，机制不重复累加，分歧显示依据',()=>{
  const {OW}=fixture(), R=OW.review;
  assert.equal(R.pair('dva','echo').experience,.9);
  assert.equal(R.pair('ashe','mercy').experience,2);
  assert.equal(R.pair('mercy','ashe').score,-2);
  assert.equal(R.pair('zarya','dva').mechanic,0);
  assert.equal(R.pair('zarya','mercy').score,0);
  const split=R.assess('tracer','mercy',{raw:2,score:2},{direction:-1,reason:'条件'});
  assert.equal(split.score,0);
  assert.match(split.reason,/统计偏向本方.*机制偏向对手/);
});
test('复核前暂停经验加分，贡献人数为零或正反方向不符时停用统计调整',()=>{
  const {OW}=fixture(), D=OW.data;
  const d=structuredClone(data);
  const a=D.IDX.ashe,b=D.IDX.mercy;
  d.patches={ashe:[{m:'5v5',k:'balance',d:'2027-01-01',g:[]}]};
  d.counterMeta['5v5'][a][b][2]=0;
  assert.equal(D.useData(d,'test'),true);
  assert.equal(OW.review.status('ashe','mercy'),'stale');
  assert.equal(OW.review.pair('ashe','mercy').score,0);
  d.counterMeta['5v5'][a][b]=[80,50,300];
  assert.equal(D.counterEvidence('ashe','mercy').score,0);
  OW.cfg.slots=6;
  assert.equal(OW.review.pair('ashe','mercy').score,2);
});

test('无解释的轻微评分不投票，有理由的 6 比 4 仍可参与',()=>{
  const {OW}=fixture();
  for(const n of [5,6]){
    OW.cfg.slots=n;
    for(const [a,b] of [['hazard','mercy'],['mercy','hazard']]){
      const p=OW.review.pair(a,b);
      assert.equal(p.review,null);
      assert.equal(p.score,0);
      assert.equal(p.clear,false);
      assert.notEqual(p.ev.raw,0);
    }
    assert.equal(OW.review.status('dva','baptiste'),'singleGood');
    assert.equal(OW.review.status('winston','mercy'),'singleGood');
    assert.notEqual(OW.review.status('anran','emre'),'unknown');
  }
});
