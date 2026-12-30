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
  assert.deepEqual(counts,{good:220,bad:220,singleGood:443,singleBad:443,split:22,unknown:1622});
  assert.equal(OW.review.status('hudson','dva'),'unknown');
  assert.equal(OW.review.status('tracer','mercy'),'split');
});
test('宗师跨模式只显示经验方向，分歧不加入推荐理由，保持原始对位',()=>{
  const {OW,setLineup}=fixture();
  for(const n of [5,6]){
    OW.cfg.slots=n;
    setLineup({enemy:['mercy','ana'],n});
    const before=OW.data.counterEvidence('tracer','ana');
    OW.data.setRank(7);
    const result=OW.recommend.recList();
    const advice=OW.recommend.rankAdvice(result.rows);
    const name=id=>OW.data.H[id].cn;
    const match=t=>t.hero===name('tracer')&&t.enemy===name('mercy');
    assert.ok(advice.disagreements.some(match));
    assert.ok(!advice.tips.some(match));
    assert.ok(advice.tips.some(t=>t.hero===name('tracer')&&t.enemy===name('ana')));
    assert.deepEqual(OW.data.counterEvidence('tracer','ana'),before);
    assert.match(OW.ui.recRowsHtml(result),/两站有分歧/);
    OW.data.setRank(null);
  }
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
    assert.equal(row.mechanic+row.experience,2);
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
    assert.equal(cur.experience+cur.mechanic+cur.counter,2);
    assert.equal(pick.score,+cur.score.toFixed(1));
    assert.ok(pick.mechanics.some(m=>m.positive && m.reason.includes('飞行')));
    assert.equal(pick.bad.length+pick.statsBad.length,0);
    assert.equal(R.threats(['mercy'],[D.H.ashe]).list[0].best[0][1],2);
    assert.match(OW.ui.reviewHtml('ashe'),/天使 +[+]2/);
    for(const id of ['ashe','cassidy','widowmaker','soldier-76']){
      assert.ok(OW.review.pair(id,'mercy').score>0);
    }
  }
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

test('仅统计倾向低于半分时按中性，保留原始证据和两站标签',()=>{
  const {OW,setLineup}=fixture();
  const R=OW.review;
  const p=R.pair('anran','ramattra');
  assert.equal(p.ev.score,-.45);
  assert.equal(p.score,0);
  assert.equal(R.pair('ramattra','anran').score,0);
  assert.equal(R.pair('widowmaker','wrecking-ball').score,-3);
  assert.equal(R.pair('ana','baptiste').score,0);
  setLineup({enemy:['wrecking-ball']});
  const row=OW.recommend.evalHero('widowmaker',OW.recommend.recCtx());
  assert.match(OW.ui.reasonChips(row),/两站一致/);
  OW.cfg.slots=6;
  assert.equal(R.pair('anran','ramattra').score,-.8);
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
test('全英雄逐一作为对手，推荐、逐个应对和悬浮窗只列明确目标',()=>{
  const {OW,setLineup}=fixture(),R=OW.recommend;
  Object.assign(OW.cfg,{openOn:true,rankLo:null,rankHi:null});
  for(const n of [5,6]){
    OW.cfg.slots=n;
    for(const {id} of data.heroes){
      const state=setLineup({enemy:[id],n}); state.clock=15;
      const res=R.recList(), picks=R.deskSummary(55).picks;
      assert.equal(res.ctx.opening,null);
      for(const row of res.rows){
        const p=OW.review.pair(row.h.id,id);
        assert.ok(row.targets.includes(id) && row.matchupScore>=1 && p.score>=1.5 && p.review.tier>=2);
        assert.ok(p.review?.state==='good'||p.me?.score>0||
          (p.review?.state==='singleGood' && p.ev.kind==='duel' && p.ev.score>=.5));
        assert.ok(Math.abs(row.contextScore)<=.45);
      }
      const names=res.rows.map(r=>r.h.cn).sort();
      assert.deepEqual(picks.map(p=>p.cn).sort(),names);
      for(const p of picks) assert.ok(p.targets.includes(OW.data.H[id].cn));
      for(const [a] of R.threats([id],res.cands).list[0].best) assert.ok(OW.review.pair(a,id).clear);
    }
  }
});
test('无明显克制时不凑数，也不因地图、强度、英雄池或队友搭配硬推换人',()=>{
  const {OW,setLineup}=fixture(),R=OW.recommend;
  Object.assign(OW.cfg,{poolOnly:true,pool:['hazard'],map:'ilios',mapOn:true,openOn:true,tierOn:true});
  const state=setLineup({enemy:['mercy'],ally:['zarya','ana'],me:0});
  state.clock=10;
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.swapPlan(R.recCtx()).kind,'none');
  assert.equal(R.deskSummary().picks.length,0);
  assert.match(OW.ui.recRowsHtml(R.recList()),/暂无明显克制/);
  OW.cfg.pool=[];
  assert.equal(R.deskSummary().picks.length,0);
  assert.match(OW.ui.recRowsHtml(R.recList()),/英雄池为空/);
});

test('同向不等于强克制，五组联网抽查在两种模式均按强度分流',()=>{
  const {OW,setLineup}=fixture();
  for(const slots of [5,6]){
    OW.cfg.slots=slots;
    for(const [a,b,clear] of [['pharah','venture',true],['sombra','baptiste',true],
      ['vendetta','emre',false],['widowmaker','mei',false],['wrecking-ball','ashe',false]]){
      const p=OW.review.pair(a,b);
      assert.equal(p.review.state,'good');
      assert.equal(p.clear,clear);
      assert.equal(p.strength,clear?'较强克制':'轻微优势');
      assert.ok(clear?p.score>=1.5 && p.score<2.5:p.score>0 && p.score<1.5);
      setLineup({enemy:[b],n:slots});
      assert.equal(OW.recommend.recList().rows.some(r=>r.h.id===a),clear);
      assert.equal(OW.recommend.deskSummary(55).picks.some(r=>r.cn===OW.data.H[a].cn),clear);
    }
    assert.equal(OW.review.pair('zarya','dva').strength,'明显硬克');
  }
});

test('每日真实数据：名单变化和数值漂移时仍保持对位、界面与证据不变量',()=>{
  const {OW,setLineup}=fixture(live), R=OW.recommend;
  const ids=live.heroes.map(h=>h.id);
  const inverse={good:'bad',bad:'good',singleGood:'singleBad',singleBad:'singleGood',split:'split',unknown:'unknown',stale:'stale'};
  for(const mode of [5,6]){
    OW.cfg.slots=mode;
    for(const a of ids){
      const html=OW.ui.reviewHtml(a);
      const shown=[...html.matchAll(/data-hero="([^"]+)"/g)].map(m=>m[1]);
      assert.deepEqual(shown.sort(),ids.filter(id=>id!==a).sort());
      for(const b of ids){
        if(a===b) continue;
        assert.equal(OW.review.status(b,a),inverse[OW.review.status(a,b)],a+' '+b);
        const p=OW.review.pair(a,b),q=OW.review.pair(b,a);
        assert.equal(p.score==null,q.score==null);
        if(p.score!=null) assert.ok(Number.isFinite(p.score)&&Math.abs(p.score+q.score)<1e-8,a+' '+b);
        if(p.clear) assert.ok(p.score>=1.5 && p.review?.tier>=2);
      }
      setLineup({enemy:[a],n:mode});
      const res=R.recList();
      for(const r of res.rows) assert.ok(r.targets.includes(a)&&r.matchupScore>=1);
      assert.deepEqual(R.deskSummary(ids.length).picks.map(p=>p.cn).sort(),res.rows.map(r=>r.h.cn).sort());
    }
  }
});
