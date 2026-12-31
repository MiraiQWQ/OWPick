'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {counterKeys,nextSlot}=require('../desktop/counter-keys');
const {load,plain}=require('./load');

test('轮换保留空结果，跳过空位并从最后一人回到第一人',()=>{
  const slots=[null,{rows:[]},null,null,null,{rows:[{}]}];
  assert.equal(nextSlot(slots,0),2);
  assert.equal(nextSlot(slots,2),6);
  assert.equal(nextSlot(slots,6),2);
  assert.equal(nextSlot([null,{}],2),2);
  assert.equal(nextSlot([null,null],0),0);
});

const keys={Tab:15,1:2,2:3,3:4,4:5,5:6,6:7};
test('主键盘 1–6 需先按 Tab，忽略长按、其他组合键及小键盘',()=>{
  const input=counterKeys(keys);
  const down=(keycode,extra)=>input.down({keycode,...extra});
  assert.equal(down(keys[1]),undefined);
  down(keys.Tab);
  assert.equal(down(keys[1]),undefined);
  input.up(keys[1]);
  for(let slot=1;slot<=6;slot++){
    assert.equal(down(keys[slot]),slot);
    assert.equal(down(keys[slot]),undefined);
    input.up(keys[slot]);
  }
  for(const modifier of ['altKey','ctrlKey','metaKey','shiftKey']){
    assert.equal(down(keys[2],{[modifier]:true}),undefined);
    input.up(keys[2]);
  }
  assert.equal(down(79),undefined);
  input.up(keys.Tab);
  assert.equal(down(keys[6]),undefined);
});

test('悬浮窗按记分板行号查克星，空位不挤占后续行号；6v6 第六位支持直查和轮换',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:5,role:'damage'}});
  OW.data.initData();
  setLineup({ally:['tracer','ashe'],me:0,enemy:['','mercy','','','pharah']});
  const {counters}=OW.recommend.deskSummary();
  assert.equal(counters.length,5);
  assert.equal(counters[0],null);
  assert.equal(counters[1].enemy,'天使');
  assert.equal(counters[4].enemy,'法老之鹰');
  const expected=OW.recommend.countersFor('pharah');
  assert.ok(expected.length);
  assert.deepEqual(plain(counters[4].rows),plain(expected.map(({h,p})=>({
    name:h.cn,duo:null,team:OW.recommend.scoreText(p.team),score:OW.recommend.scoreText(p.value),wr:p.wr.toFixed(1)+'%'
  }))));
  OW.cfg.slots=6;
  setLineup({ally:['tracer','ashe'],me:0,enemy:['','mercy','','','','pharah'],n:6});
  const six=OW.recommend.deskSummary().counters;
  assert.equal(six.length,6);
  assert.equal(six[5].enemy,'法老之鹰');
  assert.ok(six[5].rows.length>0);
  assert.equal(nextSlot(six,2),6);
  assert.equal(nextSlot(six,6),2);
  const expectedSix=OW.recommend.countersFor('pharah');
  for(const [i,r] of six[5].rows.entries()){
    assert.equal(r.wr,'');
    assert.equal(r.team,OW.recommend.scoreText(expectedSix[i].p.team));
    assert.equal(r.score,OW.recommend.scoreText(expectedSix[i].p.value));
  }
});
