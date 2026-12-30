'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cards,assess,compare}=require('../prototype/tactical-five.js');
const own=['winston','pharah','other-damage','ana','lucio'];
const enemy=['winston','pharah','ashe','ana','lucio'];
test('exactly five heroes across the three roles',()=>{
  assert.equal(Object.keys(cards).length,5);
  assert.deepEqual(new Set(Object.values(cards).map(x=>x.role)),new Set(['tank','damage','support']));
});
test('known flier pressure triggers conditional answer, unknown teammate is not a missing capability',()=>{
  const b=assess(own,enemy);
  assert.equal(b.unknownAllies,1);
  assert.equal(b.issues.find(x=>x.key==='air').state,'uncertain');
  const p=compare(own,enemy,1,'ashe');
  assert.equal(p.kind,'conditional');
  assert.ok(p.improved.includes('空中压力'));
  assert.equal(p.lost.length,0);
});
test('if a teammate already supplies primary anti-air, no automatic air deficiency',()=>{
  const p=assess(['winston','ashe','pharah','ana','lucio'],enemy);
  assert.equal(p.issues.find(x=>x.key==='air').state,'covered');
});
test('two air threats can be answered by a primary and supplemental answer, not by close-range tools alone',()=>{
  const two=['winston','pharah','pharah','ana','lucio']; // Synthetic duplicate for stress-testing rules, not legal game lineup.
  assert.equal(assess(['winston','ashe','other','ana','lucio'],two).issues.find(x=>x.key==='air').state,'covered');
  assert.equal(assess(own,two).issues.find(x=>x.key==='air').state,'uncertain');
});
test('swapping close-range support for ranged support may solve healing but lose protection and speed',()=>{
  const p=compare(['winston','ashe','pharah','lucio','other-support'],enemy,3,'ana');
  assert.equal(p.kind,'tradeoff');
  assert.ok(p.improved.includes('分散阵容的持续治疗'));
  assert.ok(p.lost.includes('进场／撤退配合'));
});
test('swapping ranged support away can lose coverage despite better peel',()=>{
  const p=compare(['winston','ashe','pharah','ana','other-support'],enemy,3,'lucio');
  assert.equal(p.kind,'tradeoff');
  assert.ok(p.lost.includes('分散阵容的持续治疗'));
  assert.ok(p.improved.includes('切入及后排保护'));
});
test('role lock, duplicate pick and unknown hero enforced',()=>{
  assert.equal(compare(own,enemy,1,'ana').kind,'invalid');
  assert.equal(compare(['winston','ashe','pharah','ana','lucio'],enemy,1,'pharah').kind,'invalid');
  assert.equal(compare(own,enemy,1,'unmodeled').kind,'unknown');
});
test('order of teammates/opponents does not change qualitative demand states',()=>{
  const state=x=>Object.fromEntries(x.issues.map(y=>[y.key,y.state]));
  assert.deepEqual(state(assess(own,enemy)),state(assess([...own].reverse(),[...enemy].reverse())));
});
test('all unknown heroes never give forced swap advice',()=>{
  const p=compare(['ashe','unknown','unknown','unknown','unknown'],['unknown','unknown','unknown','unknown','unknown'],0,'pharah');
  assert.equal(p.kind,'unknown');
});
