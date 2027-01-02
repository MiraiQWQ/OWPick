'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load');
const data=require('./fixtures/review-regression.json');
const live=require('../data.json');

function fixture(snapshot=data,cfg={}){
  const e=load({cfg:{slots:5,map:'ilios',mapOn:true,openOn:true,role:'all',excl:true,...cfg}});
  e.OW.data.useData(structuredClone(snapshot),'test');
  return {...e,R:e.OW.recommend,D:e.OW.data};
}

test('全部真实地图在开局不依赖敌人，按本图胜率筛选或回退版本强势，主界面与悬浮窗一致',()=>{
  const {OW,R,D}=fixture(live);
  for(const map of D.mapList()){
    D.setMap(map.id);
    const res=R.recList(), s=R.deskSummary();
    const expected=D.HEROES.filter(h=>map.b[h.id]>=2 || (map.b[h.id]>=1 && OW.review.mapConfirmed(map.id,h.id)));
    assert.ok(res.opening);
    assert.deepEqual(plain(s.picks.map(p=>p.name)),plain(res.rows.map(r=>r.h.cn)));
    assert.equal(s.opening.mode,res.opening.mode);
    if(expected.length){
      assert.equal(res.opening.mode,'map');
      assert.ok(res.rows.length>=1 && res.rows.length<=3);
      assert.ok(res.rows.every(r=>r.mapOpening && (r.confirmed || r.mb>=2)));
      assert.ok(res.rows.every((r,i)=>!i || (!r.confirmed && res.rows[i-1].confirmed) || r.score<=res.rows[i-1].score+1e-9));
    }else{
      assert.equal(res.opening.mode,'version');
      assert.ok(res.rows.length>=1 && res.rows.length<=3);
      assert.ok(res.rows.every(r=>r.versionOpening && r.st.wr>=51.5));
    }
  }
});

test('开局地图双重支持优先，门槛含 1.0，排除队友且严格英雄池不自动放宽',()=>{
  const {OW,R,D,setLineup}=fixture();
  D.curMap().b={pharah:1,ashe:2.5,mercy:0.9,ana:2};
  setLineup({ally:['ana']});
  const res=R.recList();
  assert.equal(res.opening.mode,'map');
  assert.deepEqual(plain(res.rows.map(r=>r.h.id)),['pharah','ashe']);
  assert.deepEqual(plain(res.rows.map(r=>r.openingTag)),['双重支持','本图强势']);
  D.curMap().b={pharah:1,ashe:1.9,mercy:0.9,ana:2};
  assert.deepEqual(plain(R.recList().rows.map(r=>r.h.id)),['pharah']);
  Object.assign(OW.cfg,{poolOnly:true,pool:['mercy']});
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.deskSummary().picks.length,0);
});

test('识别敌人后立即切回 3.0.0 对位推荐，且对位分不受地图加成影响',()=>{
  const {R,D,setLineup}=fixture(live);
  D.setMap('ilios');
  const s=setLineup({enemy:['pharah']}); s.clock=5;
  const withMap=R.recList();
  assert.equal(withMap.opening,undefined);
  D.setMap('');
  const noMap=R.recList();
  assert.equal(noMap.opening,undefined);
  assert.deepEqual(plain(withMap.rows.map(r=>[r.h.id,r.score])),plain(noMap.rows.map(r=>[r.h.id,r.score])));
});

test('时间超 15 秒、识别失败或空阵容无图时不触发开局推荐',()=>{
  const {R,D,setLineup}=fixture(live);
  D.setMap('ilios');
  const s=setLineup({}); s.clock=16;
  assert.equal(R.openingInfo(),null);
  assert.equal(R.recList().rows.length,0);
  s.clock=null; s.enemy[0].thumbUrl='shot'; s.enemy[0].unknown=false;
  assert.equal(R.openingInfo(),null);
  assert.equal(R.recList().rows.length,0);
  D.setMap('');
  setLineup({});
  assert.equal(R.openingInfo(),null);
  assert.equal(R.recList().verdict,'请截图或手动选择敌方英雄');
});

test('6v6 与关闭地图参考时不启用地图加成，版本回退按当前模式与所选段位且不借 5v5 数据',()=>{
  const snapshot=structuredClone(data);
  snapshot.stats={
    '5v5':{ashe:{wr:55,pr:10,t:'S',n:5000},pharah:{wr:49,pr:5,t:'C',n:5000}},
    '6v6':{pharah:{wr:52,pr:8,t:'A',n:3000}},
  };
  snapshot.rankStats={
    src:'test',
    ranks:['bronze','silver','gold','platinum','emerald','diamond','master','grandmaster'],
    h:{ashe:Array(8).fill([48,9]),pharah:Array(8).fill([54,9])},
  };
  const {OW,R,D,setLineup}=fixture(snapshot,{role:'damage',poolOnly:true,pool:['ashe','pharah']});
  D.curMap().b={};
  assert.deepEqual(plain(R.recList().rows.map(r=>r.h.id)),['ashe']);
  D.setRank(0);
  assert.deepEqual(plain(R.recList().rows.map(r=>r.h.id)),['pharah']);
  OW.cfg.slots=6;
  setLineup({ally:['ana'],n:6});
  D.curMap().b={ashe:10};
  const six=R.recList();
  assert.equal(six.opening.mode,'version');
  assert.deepEqual(plain(six.rows.map(r=>r.h.id)),['pharah']);
  OW.cfg.slots=5; OW.cfg.mapOn=false;
  setLineup({ally:['ana'],n:5});
  assert.equal(R.recList().opening.mode,'version');
});

test('开局已选英雄时给出温和建议，并在缺同模式强度数据时注明',()=>{
  const snapshot=structuredClone(data);
  snapshot.stats={'5v5':{ashe:{wr:54,pr:10,t:'S',n:5000}}};
  const {R,D,setLineup}=fixture(snapshot);
  D.curMap().b={};
  setLineup({ally:['genji'],me:0});
  const res=R.recList();
  assert.equal(res.opening.mode,'version');
  assert.equal(res.level,'stay');
  assert.match(res.verdict,/缺同模式强度数据/);
  assert.equal(R.deskSummary().verdict,res.verdict);
});
