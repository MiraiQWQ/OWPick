'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load');
const cfg={slots:5,roleWeighting:false,role:'all',excl:false,fill:false,synOn:false,tierOn:false,styleOn:false,famOn:false,mapOn:false,pool:[],poolNo:[],poolOnly:false,openOn:false};
function make({values=[],patches={}}={}){
  const heroes=['zarya','dva','genji','symmetra','ashe','mercy','winston','pharah','ana','roadhog','kiriko','mei','widowmaker','tracer'].map(id=>({id,en:id,cn:id,role:['zarya','dva','winston','roadhog'].includes(id)?'tank':['ana','mercy','kiriko'].includes(id)?'support':'damage'}));
  const i=id=>heroes.findIndex(h=>h.id===id), matrix=heroes.map(()=>heroes.map(()=>null));
  values.forEach(([a,b,v])=>{matrix[i(a)][i(b)]=v;matrix[i(b)][i(a)]=-v;});
  const env=load({cfg});env.OW.data.useData({heroes,matrix,patches,updated:'2026-12-29'},'test');
  return {...env,D:env.OW.data,R:env.OW.recommend};
}
test('mechanics: Zarya beam defeats D.Va matrix, but cannot assert a universal hard counter',()=>{
  const {D}=make();
  const e=D.mechanicalEvidence('zarya','dva'), reverse=D.mechanicalEvidence('dva','zarya');
  assert.equal(e.kind,'技能交互'); assert.match(e.reason,/光束/); assert.match(e.reason,/射程/);
  assert.equal(e.score,-reverse.score); assert.equal(D.M('zarya','dva'),null);assert.equal(D.counterEvidence('zarya','dva'),null);
});

test('mechanics: 2026 已确认特殊对位轻度纠偏、反失真、互克与对称性',()=>{
  const env=load({data:true,cfg:{slots:5,rankLo:null,rankHi:null}});
  assert.equal(env.OW.data.initData(),true);
  const D=env.OW.data;
  // 反常识统计已修正：天使不再反克黑百合/艾什，法老之鹰绝对克死神，黑百合正分打飞天猫
  assert.ok(D.M('widowmaker','mercy')>0,'黑百合应对天使为正分');
  assert.ok(D.M('ashe','mercy')>0,'艾什应对天使为正分');
  assert.ok(D.M('pharah','reaper')>0,'法老之鹰绝对克制死神');
  assert.ok(D.M('widowmaker','jetpack-cat')>0,'黑百合应对 200 血飞天猫为正分');
  // 辅助位对法老之鹰特殊规则：飞天猫强于朱诺/血律且均带辅助位标签，不再虚高超艾什一倍
  assert.equal(D.mechanicalEvidence('jetpack-cat','pharah').tag,'辅助防空');
  assert.equal(D.mechanicalEvidence('juno','pharah').tag,'辅助限制');
  assert.equal(D.mechanicalEvidence('doctrine','pharah').tag,'辅助限制');
  assert.ok(D.M('jetpack-cat','pharah')>D.M('juno','pharah'));
  assert.ok(D.M('ashe','pharah')>D.M('juno','pharah'));
  // 功能型克制已轻度纠偏为正分
  for(const [a,b] of [
    ['zarya','dva'], ['ana','mauga'], ['ana','junker-queen'], ['kiriko','ana'],
    ['brigitte','tracer'], ['brigitte','wrecking-ball'], ['brigitte','doomfist'],
    ['mei','wrecking-ball'], ['roadhog','wrecking-ball'], ['mizuki','wrecking-ball'],
    ['hudson','wrecking-ball'], ['doomfist','hudson'], ['reinhardt','hudson']
  ]){
    assert.ok(D.M(a,b)>0,`${a} 应对 ${b} 纠偏后应为正分，实际 ${D.M(a,b)}`);
  }
  // 互克 / 风险 / 2026 版本提醒方向为 0，斩仇打查莉娅拉回正常区间，路霸废品压缩器加入光束自动规则
  assert.equal(D.mechanicalEvidence('symmetra','dva').direction,0);
  assert.equal(D.mechanicalEvidence('domina','dva').direction,0);
  assert.match(D.mechanicalEvidence('domina','dva').reason,/前半段低伤害/);
  assert.equal(D.mechanicalEvidence('sombra','wrecking-ball').direction,0);
  assert.ok(Math.abs(D.M('vendetta','zarya'))<1.5,'斩仇打查莉娅应拉回正常对位区间');
  assert.match(D.mechanicalEvidence('zarya','roadhog').reason,/飞射物防御/);
  assert.match(D.mechanicalEvidence('zarya','mizuki').reason,/护魂结界/);
  // 纠偏严格正反对称，且 6v6 禁用纠偏返回 0 / M 返回 null
  for(let i=0;i<D.HEROES.length;i++) for(let j=i+1;j<D.HEROES.length;j++){
    const a=D.HEROES[i].id, b=D.HEROES[j].id;
    assert.ok(Math.abs(D.mechAdjust(a,b)+D.mechAdjust(b,a))<1e-9);
    assert.ok(Math.abs(D.M(a,b)+D.M(b,a))<1e-8);
  }
  env.OW.cfg.slots=6;
  assert.equal(D.mechAdjust('pharah','reaper'),0);
  assert.equal(D.M('pharah','reaper'),null);
});
