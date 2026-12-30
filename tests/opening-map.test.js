'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./load');
const data=require('./fixtures/review-regression.json');
const live=require('../data.json');
function fixture(snapshot=data){
  const e=load({cfg:{slots:5,map:'ilios',mapOn:true,openOn:true,role:'all',fill:false,excl:true}});
  e.OW.data.useData(structuredClone(snapshot),'test');
  e.run('ui/render.js');
  return {...e,R:e.OW.recommend,D:e.OW.data};
}
test('全部地图开局不依赖敌人，按自己的胜率提升筛选，主界面和悬浮窗一致',()=>{
  const {OW,R,D}=fixture(live);
  for(const map of D.mapList()){
    D.setMap(map.id);
    const res=R.recList(), s=R.deskSummary(3);
    const count=D.HEROES.filter(h=>map.b[h.id]>=2 || (map.b[h.id]>=1 && OW.review.mapConfirmed(map.id,h.id))).length;
    assert.ok(res.ctx.mapOpening);
    assert.deepEqual(s.picks.map(p=>p.cn),res.rows.slice(0,3).map(r=>r.h.cn));
    if(count){
      assert.equal(s.openingMode,'map');assert.ok(s.mapOpening);
      assert.equal(res.rows.length,count);
      assert.ok(res.rows.every((r,i)=>r.mb>=1 && !r.targets.length && (!i||(!r.confirmed && res.rows[i-1].confirmed)||r.mb<=res.rows[i-1].mb)));
      assert.match(OW.ui.recRowsHtml(res),/本图胜率/);
    }else{
      assert.equal(s.openingMode,'version');assert.ok(!s.mapOpening);
      assert.ok(res.rows.length && res.rows.every(r=>r.versionOpening && r.st.wr>=51.5 && !r.targets.length));
      assert.match(OW.ui.recRowsHtml(res),/版本强势/);
    }
  }
});
test('门槛包含 1.0，弱提升、缺值、已选队友以及英雄池外人选不能补位',()=>{
  const {OW,R,D,setLineup}=fixture();
  D.curMap().b={pharah:1,ashe:1.9,mercy:.9,ana:2};
  setLineup({ally:['ana']});
  assert.deepEqual(Array.from(R.recList().rows,r=>r.h.id),['pharah']);
  Object.assign(OW.cfg,{poolOnly:true,pool:['mercy']});
  assert.equal(R.deskSummary().picks.length,0);
  assert.match(OW.ui.recRowsHtml(R.recList()),/没有本图胜率明显提高/);
});
test('识别敌人后立即恢复克制筛选，6v6 和关掉地图参考时不使用地图提升门槛',()=>{
  const {OW,R,D,setLineup}=fixture();
  D.curMap().b={hazard:10};
  const state=setLineup({enemy:['mercy']}); state.clock=5;
  const res=R.recList();
  assert.ok(!res.ctx.opening && !res.rows.some(r=>r.h.id==='hazard'));
  assert.ok(res.rows.some(r=>r.h.id==='ashe'));
  setLineup({ally:['ana']});
  for(const [slots,mapOn] of [[6,true],[5,false]]){
    Object.assign(OW.cfg,{slots,mapOn});
    const result=R.recList();
    assert.ok(result.ctx.opening && !result.ctx.mapOpening);
    assert.ok(result.rows.length>1 && result.rows.every(r=>!r.mb));
  }
});

test('双重支持优先，仅统计需至少 2 点，地图切换不复用旧图',()=>{
  const {R,D}=fixture();
  D.curMap().b={pharah:1,ashe:2,mercy:1.9,lucio:.9};
  const rows=R.recList().rows;
  assert.deepEqual(Array.from(rows,r=>r.h.id),['pharah','ashe']);
  assert.deepEqual(Array.from(R.deskSummary(3).picks,p=>p.confirmed),[true,false]);
  D.setMap('havana');
  D.curMap().b={pharah:1};
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.deskSummary().picks.length,0);
});

test('开局没有突出地图候选时，只在当前职责/严格英雄池内回退到版本强势，界面和换人一致',()=>{
  const snapshot=structuredClone(data);
  snapshot.stats={'5v5':{
    ashe:{wr:53,pr:10,t:'S',n:5000},
    pharah:{wr:51.5,pr:5,t:'A',n:5000},
    mercy:{wr:55,pr:10,t:'S',n:5000},
    genji:{wr:50.5,pr:10,t:'B',n:5000},
    tracer:{wr:51.4,pr:10,t:'B',n:5000}
  }};
  const {OW,R,D,setLineup}=fixture(snapshot);
  Object.assign(OW.cfg,{tierOn:true,role:'damage',poolOnly:true,pool:['ashe','pharah','mercy','genji','tracer']});
  D.curMap().b={mercy:4,genji:1.9,ashe:1.8};
  setLineup({ally:['genji'],me:0});
  const res=R.recList(), overlay=R.deskSummary(), sw=R.swapPlan(res.ctx);
  assert.equal(res.ctx.openingMode,'version');
  assert.deepEqual(Array.from(res.rows,r=>r.h.id),['ashe','pharah']);
  assert.deepEqual(Array.from(overlay.picks,p=>p.cn),Array.from(res.rows,r=>r.h.cn));
  assert.equal(overlay.openingMode,'version');
  assert.ok(res.rows.every(r=>r.versionOpening && r.counter===0 && !r.targets.length));
  assert.equal(sw.bestType,'version');
  assert.equal(sw.best.h.id,'ashe');
  assert.match(OW.ui.recRowsHtml(res),/版本强势（开局回退）/);
  assert.match(OW.ui.swapHtml(sw),/版本强势/);
  assert.match(overlay.swap.text,/版本强势/);
  // 地图门槛一旦满足，版本再高也不能取代地图；当前英雄已经适合地图时不建议别的版本英雄。
  D.curMap().b={genji:2,ashe:1.9};
  const m=R.recList();assert.equal(m.ctx.openingMode,'map');
  assert.deepEqual(Array.from(m.rows,r=>r.h.id),['genji']);
  assert.equal(R.swapPlan(m.ctx).best,undefined);
  // 版本强势位被英雄池/队友排除则不从外面补位。
  D.curMap().b={};OW.cfg.pool=['genji'];assert.equal(R.recList().rows.length,0);
  OW.cfg.pool=[];assert.equal(R.deskSummary().picks.length,0);
});
test('开局版本回退不把缺失数据当强势，不把5v5胜率当6v6；使用所选段位强度',()=>{
  const snapshot=structuredClone(data);
  snapshot.stats={'5v5':{ashe:{wr:55,pr:10,t:'S',n:5000},pharah:{wr:49,pr:5,t:'C',n:5000}},
    '6v6':{pharah:{wr:52,pr:8,t:'A',n:3000}}};
  const {OW,R,D,setLineup}=fixture(snapshot);
  Object.assign(OW.cfg,{tierOn:true,role:'damage',poolOnly:true,pool:['ashe','pharah']});
  D.curMap().b={};assert.deepEqual(Array.from(R.recList().rows,r=>r.h.id),['ashe']);
  // Override the selected rank's statistics, deliberately opposite to the overall data.
  const r2=structuredClone(snapshot);r2.rankStats={src:'test',ranks:['bronze','silver','gold','platinum','emerald','diamond','master','grandmaster'],
    h:{ashe:Array(8).fill([48,9]),pharah:Array(8).fill([54,9])}};
  D.useData(r2,'test');D.curMap().b={};D.setRank(0);
  assert.deepEqual(Array.from(R.recList().rows,r=>r.h.id),['pharah']);
  assert.match(R.recSubText(R.recList()),/青铜/);
  OW.cfg.slots=6;setLineup({ally:['ana'],n:6});
  assert.deepEqual(Array.from(R.recList().rows,r=>r.h.id),['pharah']);
  assert.deepEqual(Array.from(R.deskSummary().picks,p=>p.cn),[D.H.pharah.cn]);
  OW.cfg.pool=['ashe'];
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.deskSummary().picks.length,0);
});

test('版本回退且当前英雄缺同模式数据时，只提供参考、不声称已知换人改善',()=>{
  const snapshot=structuredClone(data);snapshot.stats={'5v5':{ashe:{wr:54,pr:10,t:'S',n:5000}}};
  const {R,D,OW,setLineup}=fixture(snapshot);D.curMap().b={};OW.cfg.tierOn=true;
  setLineup({ally:['genji'],me:0});const sw=R.swapPlan(R.recCtx());
  assert.ok(sw.comparisonUnknown);assert.equal(sw.kind,'close');
  assert.match(OW.ui.swapHtml(sw),/强度差未知/);assert.match(R.deskSummary().swap.text,/暂不建议盲目换人/);
});
