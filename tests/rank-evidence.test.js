'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {estimate} = require('../tools/rank-evidence');
const data = require('../data.json');
const key = {mode:'5v5',date:'2026-12-29',source:'handoff',a:'tracer',b:'ashe'};
const row = (rating,players,reversePlayers) => ({rating,players,reversePlayers});
const run = (ranks,rank='gold',all=0.6,mode='5v5') =>
  estimate({...key,mode,ranks,all},{...key,mode,rank});

test('handoff samples retain opposite directions without assuming reverse counts',()=>{
  const ranks = {gold:row(1.76,353,null),diamond:row(-3.30,126,null)};
  const [a,b] = [key.a,key.b].map(id=>data.heroes.findIndex(h=>h.id===id));
  for(const rank of ['gold','diamond']){
    const result=run(ranks,rank,data.matrix[a][b]);
    assert.equal(result.raw,ranks[rank].rating);
    assert.equal(result.n,null);
    assert.equal(result.confidence,'unknown');
    assert.deepEqual(result.parts.map(p=>p.rank),['all']);
  }
});
// All following cases are synthetic.
test('zero differs from missing',()=>{
  assert.equal(run({gold:row(0,200,200)},'gold',null).score,0);
  assert.equal(run({},'gold',null).score,null);
  assert.equal(run({gold:row(null,200,200)}).raw,null);
});
test('smaller direction controls weight and minimum',()=>{
  assert.equal(run({gold:row(2,999,49)}).score,.6);
  const r=run({gold:row(-2,999,100)});
  assert.equal(r.parts[0].weight,.5);
  assert.equal(r.score,-.7);
  assert.equal(r.confidence,'low');
});
test('grandmaster borrows master first then diamond without inventing raw data',()=>{
  const ranks={master:row(2,300,300),diamond:row(-3,300,300)};
  const r=run(ranks,'grandmaster');
  assert.equal(r.raw,null);
  assert.equal(r.confidence,'low');
  assert.deepEqual(r.parts.map(p=>p.rank),['master','all']);
  assert.equal(run({...ranks,master:null},'grandmaster').parts[0].rank,'diamond');
  assert.equal(run({gold:ranks.master},'grandmaster').score,.6);
});
test('equally close neighbors share remaining weight by sample count',()=>{
  const r=run({silver:row(2,300,300),platinum:row(-2,100,100)});
  assert.deepEqual(r.parts.map(p=>p.weight),[.375,.125,.5]);
});
test('6v6 uses its own baseline and rejects mixed snapshots',()=>{
  assert.equal(run({},'gold',1,'6v6').score,1);
  for(const change of [{mode:'6v6'},{date:'other'},{source:'other'},{a:key.b,b:key.a}]){
    assert.throws(()=>estimate(key,{...key,rank:'gold',...change}),/snapshot/);
  }
});
