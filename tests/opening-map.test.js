'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./load');
const data=require('../data.json');
function fixture(){
  const e=load({cfg:{slots:5,map:'ilios',mapOn:true,openOn:true,role:'all',fill:false,excl:true}});
  e.OW.data.useData(structuredClone(data),'test');
  e.run('ui/render.js');
  return {...e,R:e.OW.recommend,D:e.OW.data};
}
test('全部地图开局不依赖敌人，按自己的胜率提升筛选，主界面和悬浮窗一致',()=>{
  const {OW,R,D}=fixture();
  for(const map of D.mapList()){
    D.setMap(map.id);
    const res=R.recList(), s=R.deskSummary(3);
    assert.ok(res.ctx.mapOpening && s.mapOpening);
    assert.equal(res.rows.length,D.HEROES.filter(h=>map.b[h.id]>=1).length);
    assert.deepEqual(s.picks.map(p=>p.cn),res.rows.slice(0,3).map(r=>r.h.cn));
    assert.ok(res.rows.every((r,i)=>r.mb>=1 && !r.targets.length && (!i||r.mb<=res.rows[i-1].mb)));
    assert.match(OW.ui.recRowsHtml(res),/本图胜率/);
  }
});
test('门槛包含 1.0，弱提升、缺值、已选队友以及英雄池外人选不能补位',()=>{
  const {OW,R,D,setLineup}=fixture();
  D.curMap().b={ashe:1,mercy:.9,ana:2};
  setLineup({ally:['ana']});
  assert.deepEqual(Array.from(R.recList().rows,r=>r.h.id),['ashe']);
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
