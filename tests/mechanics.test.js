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
