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

test('两站一致优先，单站保持原权重，机制补足差额，分歧显示依据',()=>{
  const {OW}=fixture(), R=OW.review;
  assert.equal(R.pair('dva','echo').experience,2.1);
  assert.equal(R.pair('ashe','mercy').experience,1);
  assert.equal(R.pair('mercy','ashe').score,-1.2);
  assert.equal(R.pair('zarya','dva').mechanic,0);
  assert.equal(R.pair('zarya','mercy').score,0);
  const split=R.assess('dva','baptiste',{raw:2,score:2},{direction:-1,reason:'条件'});
  assert.equal(split.score,0);
  assert.match(split.reason,/统计偏向本方.*机制偏向对手/);
});
test('5v5 与 6v6 全表对称，方向不被综合指数翻转，经验不参与粗估胜率',()=>{
  const {OW,setLineup}=fixture();
  for(const slots of [5,6]){
    OW.cfg.slots=slots;
    for(const {id:a} of data.heroes)for(const {id:b} of data.heroes){
      if(a===b) continue;
      const p=OW.review.pair(a,b), other=OW.review.pair(b,a);
      assert.ok(Number.isFinite(p.score) && Math.abs(p.score+other.score)<1e-8,a+' '+b);
      if(p.experience) assert.ok(p.score*p.experience>0);
      if(p.ev.kind==='mixed') assert.equal(p.stat,0);
      assert.ok(Math.abs(p.stat)<=.8);
    }
    setLineup({enemy:['mercy'],ally:['ashe'],me:0});
    const R=OW.recommend, row=R.evalHero('ashe',R.recCtx());
    assert.equal(row.partEvidence.mercy.kind,'mixed');
    assert.equal(row.partEvidence.mercy.raw,-2.7);
    assert.equal(row.partEvidence.mercy.peer,92);
    assert.equal(row.counter,0);
    assert.equal(row.mechanic+row.experience,1.2);
    assert.equal(OW.review.pair('zarya','mercy').score,0);
    const win=R.matchup().win, original=OW.review.pair;
    OW.review.pair=()=>{throw Error('经验不应参与胜率')};
    assert.equal(R.matchup().win,win);
    OW.review.pair=original;
  }
});

test('网页、换人比较、逐个应对和悬浮窗对枪位的提示相同',()=>{
  const {OW,setLineup}=fixture();
  const R=OW.recommend, D=OW.data;
  for(const n of [5,6]){
    OW.cfg.slots=n;
    setLineup({enemy:['mercy'],ally:['ashe'],me:0,n});
    const cur=R.swapPlan(R.recCtx()).cur, name=D.H.ashe.cn;
    const pick=R.deskSummary(55).picks.find(p=>p.cn===name);
    assert.equal(cur.experience+cur.mechanic+cur.counter,1.2);
    assert.equal(pick.score,+cur.score.toFixed(1));
    assert.ok(pick.mechanics.some(m=>m.positive && m.reason.includes('飞行')));
    assert.equal(pick.bad.length+pick.statsBad.length,0);
    assert.equal(R.threats(['mercy'],[D.H.ashe]).list[0].best[0][1],1.2);
    assert.match(OW.ui.reviewHtml('ashe'),/天使 +[+]1[.]2/);
    for(const id of ['ashe','cassidy','widowmaker','soldier-76']){
      assert.ok(OW.review.pair(id,'mercy').score>0);
    }
  }
});
test('复核前暂停经验加分，贡献人数为零或正反方向不符时停用统计调整',()=>{
  const {OW}=fixture(), D=OW.data;
  const d=structuredClone(data);
  const a=D.IDX.ashe,b=D.IDX.mercy;
  d.patches={ashe:[{m:'5v5',k:'balance',d:'2027-01-01'}]};
  d.counterMeta['5v5'][a][b][2]=0;
  D.useData(d,'test');
  assert.equal(OW.review.status('ashe','mercy'),'stale');
  assert.equal(OW.review.pair('ashe','mercy').score,0);
  d.counterMeta['5v5'][a][b]=[80,50,300];
  assert.equal(D.counterEvidence('ashe','mercy').score,0);
  OW.cfg.slots=6;
  assert.equal(OW.review.pair('ashe','mercy').score,1.2);
});

test('仅统计倾向低于半分时按中性，保留原始证据和两站标签',()=>{
  const {OW,setLineup}=fixture();
  const R=OW.review;
  const p=R.pair('anran','ramattra');
  assert.equal(p.ev.score,-.45);
  assert.equal(p.score,0);
  assert.equal(R.pair('ramattra','anran').score,0);
  assert.equal(R.pair('widowmaker','wrecking-ball').score,-2.5);
  assert.equal(R.pair('ana','baptiste').score,-1.35);
  setLineup({enemy:['wrecking-ball']});
  const row=OW.recommend.evalHero('widowmaker',OW.recommend.recCtx());
  assert.match(OW.ui.reasonChips(row),/两站一致/);
  OW.cfg.slots=6;
  assert.equal(R.pair('anran','ramattra').score,-.8);
});
