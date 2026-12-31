'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load.js');
const heroes=[['ashe','damage','艾什'],['mercy','support','天使'],['lifeweaver','support','生命之梭'],['winston','tank','温斯顿'],['hanzo','damage','半藏']]
  .map(([id,role,cn])=>({id,role,cn,en:id}));
const ids=Object.fromEntries(heroes.map((h,i)=>[h.id,i]));
const empty=()=>heroes.map(()=>heroes.map(()=>null));
function make({enhanced=false, mode6=false}={}){
  const matrix=empty(),matrix6=empty(),m5=empty(),m6=empty();
  const pair=(mat,meta,a,b,v,detail)=>{mat[ids[a]][ids[b]]=v;mat[ids[b]][ids[a]]=-v;if(detail){meta[ids[a]][ids[b]]=detail;meta[ids[b]][ids[a]]=[100-detail[0],100-detail[1],detail[2]];}};
  pair(matrix,m5,'mercy','ashe',2.7,[8,55,2123]);
  pair(matrix,m5,'lifeweaver','ashe',6.1,[21,59,1857]);
  pair(matrix,m5,'winston','ashe',6.1,[62,55,1232]);
  pair(matrix,m5,'ashe','hanzo',4,[58,53,100]);
  pair(matrix,m5,'mercy','winston',-5,[12,45,400]);
  if(mode6) pair(matrix6,m6,'mercy','ashe',-4,[10,45,1000]);
  const data={heroes,matrix,updated:'2026-12-28'};
  if(mode6)data.matrix6=matrix6;
  if(enhanced){
    data.counterMeta={'5v5':m5,'6v6':mode6?m6:null};
    data.counterMetaSource={'5v5':'observed','6v6':mode6?'observed':null};
  }
  const env=load({cfg:{slots:mode6?6:5,roleWeighting:false,role:'all',excl:false,fill:false,synOn:false,tierOn:false,styleOn:false,famOn:false,mapOn:false,pool:[],poolNo:[],poolOnly:false,openOn:false}});
  env.OW.data.useData(data,'test');return {...env,D:env.OW.data,R:env.OW.recommend};
}
test('6v6 evidence stays aligned to selected matrix, missing pair falls back to 5v5',()=>{
  const {D}=make({enhanced:true,mode6:true});
  const six=D.counterEvidence('ashe','mercy'), fallback=D.counterEvidence('winston','ashe');
  assert.equal(six.mode,'6v6');assert.equal(six.raw,4);assert.equal(six.duel,90);assert.equal(six.kind,'duel');
  assert.equal(fallback.mode,'5v5');assert.equal(fallback.duel,62);
});
test('legacy unknown sample non-utility pair remains statistically informative, but not direct',()=>{
  const {D}=make();const e=D.counterEvidence('winston','ashe');assert.equal(e.kind,'stat');assert.equal(e.raw,e.score);assert.equal(e.duel,null);
});

test('actual differing directional counts use conservative minimum and scores are symmetric',()=>{
  const {D}=make({enhanced:true});
  const d=D.DATA, a=ids.winston,b=ids.ashe;
  d.counterMeta['5v5'][a][b]=[62,55,600,6.1];
  d.counterMeta['5v5'][b][a]=[38,45,100,-6.1];
  D.useData(d,'test');
  const e=D.counterEvidence('winston','ashe'),r=D.counterEvidence('ashe','winston');
  assert.equal(e.n,600);assert.equal(e.reversePlayers,100);assert.equal(r.n,100);
  assert.equal(e.sample,100);assert.equal(r.sample,100);
  assert.equal(e.kind,'unclear');assert.equal(e.score,-r.score);
  assert.equal(e.teamScore,-r.teamScore);
});
test('missing reverse observation stays missing and mirrored legacy cannot claim two-sided evidence',()=>{
  const {D}=make({enhanced:true});
  const d=D.DATA,a=ids.winston,b=ids.ashe;
  d.counterMeta['5v5'][b][a]=null;
  D.useData(d,'test');
  const e=D.counterEvidence('winston','ashe'),r=D.counterEvidence('ashe','winston');
  assert.equal(e.sample,null);assert.equal(e.paired,false);assert.equal(r.n,null);assert.equal(r.duel,null);
  assert.equal(e.kind,'unclear');assert.equal(e.score,-r.score);
  assert.equal(e.teamScore,-r.teamScore);
  d.counterMeta['5v5'][b][a]=[38,45,1232];delete d.counterMetaSource;
  D.useData(d,'legacy');
  const old=D.counterEvidence('winston','ashe');
  assert.equal(old.observed,false);assert.equal(old.sample,null);assert.equal(old.kind,'unclear');
});
test('conflicting actual stats disable scoring in both directions',()=>{
  const {D}=make({enhanced:true});
  const d=D.DATA,a=ids.winston,b=ids.ashe;
  d.counterMeta['5v5'][a][b]=[62,55,600,6.1];
  d.counterMeta['5v5'][b][a]=[38,45,700,-5];
  D.useData(d,'test');
  for(const [x,y] of [['winston','ashe'],['ashe','winston']]){
    const e=D.counterEvidence(x,y);assert.ok(e.rawConflict);assert.equal(e.score,0);assert.equal(e.teamScore,0);
  }
});
test('fresh bundle warns about retained or unavailable components',()=>{
  const {D}=make();
  const now=new Date().toISOString();
  D.useData({...D.DATA,updatedAt:now,datasetStatus:{counter5v5:{status:'refreshed',updatedAt:now},counter6v6:{status:'retained',updatedAt:null}}},'test');
  assert.ok(D.badge().old);assert.match(D.badge().text,/6v6 克制 未更新/);assert.match(D.badge().tip,/沿用旧数据（日期未知）/);
});
