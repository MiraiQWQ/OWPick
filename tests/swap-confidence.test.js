'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load,plain}=require('./load');
const data=require('../data.json');
test('低覆盖的换人门槛更高；接近分数时优先证据充分但不改原分数',()=>{
  const {OW}=load({cfg:{slots:5}});OW.data.useData(data,'test');
  const R=OW.recommend, ctx={opening:null};
  assert.equal(R.swapThreshold({coverage:.49},ctx),4);
  assert.equal(R.swapThreshold({coverage:.50},ctx),2);
  assert.equal(R.swapThreshold({coverage:0},{opening:{}}),2);
  const rows=[{h:{id:'a'},score:8,coverage:.45},{h:{id:'b'},score:7.5,coverage:1},{h:{id:'c'},score:7,coverage:.8}];
  assert.deepEqual(plain(R.orderCandidates(rows,ctx).map(x=>x.h.id)),['b','a','c']);
  assert.equal(rows[0].score,7.5);assert.equal(rows[0].reliabilityPreferred,true);
  assert.equal(R.orderCandidates([{h:{id:'a'},score:8,coverage:.45},{h:{id:'b'},score:6.9,coverage:1}],ctx)[0].h.id,'a');
});
