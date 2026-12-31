'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {load,plain}=require('./load');

function setup(ally,enemy,role=null){
  const {OW,setLineup}=load({data:true,cfg:{slots:ally.length,role:'all'}});
  assert.ok(OW.data.initData());
  const state=setLineup({ally,enemy,me:0});
  state.roleOverride=role;
  return {state,D:OW.data,R:OW.recommend,cfg:OW.cfg};
}
const flyers=['orisa','echo','pharah','mercy','juno'];
const grounded=['moira','lucio','zarya','reaper','mei'];

for(const [mine,other,role,label] of [
  ['ana','reinhardt','support','支援'],['winston','moira','tank','重装']
]) test('6v6 全部保护唯一'+label+'，明确指定其他职责可查并警告',()=>{
  const {state,D,R,cfg}=setup([mine,other,'reaper','mei','genji','tracer'],[...flyers,'dva'],'all');
  D.M=id=>id===mine?-3:D.H[id].role===role?0:4;
  const rec=R.recList();
  assert.match(rec.hint,new RegExp('唯一'+label));
  assert.ok(rec.rows.length);
  for(const r of [...rec.rows,...R.countersFor('echo'),...(rec.special?[rec.special]:[])])
    assert.equal(r.h.role,role);
  cfg.poolOnly=true;
  cfg.pool=['ashe'];
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.countersFor('echo').length,0);
  state.roleOverride='damage';
  const cross=R.recList();
  assert.equal(cross.rows[0].h.id,'ashe');
  assert.equal(cross.level,'stay');
  assert.match(cross.hint,new RegExp('没有'+label));
  assert.match(R.deskSummary().counters[1].message,new RegExp('没有'+label));
  D.M=()=>1;
  assert.equal(R.recList().rows.length,0);
  assert.equal(R.recList().preview.h.id,'ashe');
  assert.equal(R.deskSummary().option.label,'手选参考');
});

test('全部、手选与专项均不能列第三名重装',()=>{
  const {state,R,cfg}=setup(['reaper','moira','winston','sigma','genji','lucio'],[...flyers,'zarya'],'all');
  cfg.poolOnly=true;
  cfg.pool=['dva'];
  for(const role of ['all','tank']){
    state.roleOverride=role;
    const rec=R.recList();
    assert.ok(!rec.rows.length && !rec.special && !rec.preview && !R.countersFor('echo').length);
    if(role==='tank') assert.match(rec.verdict,/最多/);
  }
});

test('专项不挤综合格，不绕过池、占用、缺数据或未识别队友',()=>{
  const {state,D,R,cfg}=setup(grounded,flyers);
  D.M=id=>id==='baptiste'?1:0;
  cfg.poolOnly=true;
  cfg.pool=['baptiste'];
  const r=R.recList();
  assert.equal(r.level,'stay');
  assert.equal(r.rows.length,0);
  assert.equal(r.special.h.id,'baptiste');
  assert.match(R.deskSummary().option.reason,/对空/);
  cfg.pool=[];
  assert.ok(!R.recList().special);
  cfg.pool=['baptiste'];
  state.ally[1].hero='baptiste';
  assert.ok(!R.recList().special);
  state.ally[1].hero='';
  assert.ok(!R.recList().special);
  state.ally[1].hero='lucio';
  for(const unavailable of ['baptiste','moira']){
    D.M=(id,target)=>id===unavailable && target==='echo'?null:id==='baptiste'?1:0;
    assert.ok(!R.recList().special);
  }
  D.M=id=>id==='baptiste'?4:0;
  assert.match(R.recList().rows[0].practice,/对空/);
  assert.ok(!R.recList().special);
  state.ally[2].hero='dva';
  state.ally[3].hero='ashe';
  assert.ok(!R.recList().rows[0].practice);
});

for(const [mine,enemy,skill] of [
  ['kiriko',['junker-queen','bastion','junkrat','ana','mercy'],'净化'],
  ['baptiste',['orisa','bastion','reaper','illari','mercy'],'群疗'],
  ['brigitte',['winston','tracer','genji','ana','mercy'],'保后排'],
  ['illari',flyers,'对空'],
  ['ana',['mauga','reaper','bastion','moira','baptiste'],'禁疗']
]) test('首选失去关键'+skill+'只放轻建议，不动分数和顺序',()=>{
  const damage=mine==='brigitte'?['hanzo','widowmaker']:['reaper','mei'];
  const {D,R,cfg}=setup([mine,'mercy','reinhardt',...damage],enemy);
  cfg.poolOnly=true;
  cfg.pool=['lifeweaver','zenyatta'];
  D.M=id=>id===mine?-2:id==='lifeweaver'?4:3;
  const rec=R.recList();
  assert.equal(rec.level,'consider');
  assert.deepEqual(plain(rec.rows.map(r=>[r.h.id,r.score])),[['lifeweaver',4],['zenyatta',3]]);
  assert.match(rec.rows[0].caution,new RegExp(skill));
  assert.match(R.deskSummary().picks[0].note,new RegExp(skill));
});

test('已知地图只改提示，清除或未知时不沿用',()=>{
  const {D,R}=setup(grounded,flyers);
  const board=()=>JSON.stringify(R.recList().rows);
  const before=board();
  for(const [id,text] of [['havana','长枪线'],['dorado','高台'],['kings-row','拐角'],['unknown',''],['','']]){
    D.setMap(id);
    assert.equal(board(),before);
    const summary=R.deskSummary();
    if(text) assert.ok(summary.mapHint.includes(text));
    else assert.ok(!summary.mapHint);
  }
});


test('长枪和空中威胁并存时优先最差对位，已有切狙队友再看对空',()=>{
  const {state,D,R,cfg}=setup(['junkrat','reinhardt','mei','moira','lucio'],['sigma','widowmaker','pharah','mercy','kiriko']);
  cfg.poolOnly=true;
  cfg.pool=['genji','cassidy'];
  D.M=(id,target)=>id==='junkrat'?({widowmaker:-6,pharah:-3}[target]||3):
    (id==='genji' && target==='widowmaker' || id==='cassidy' && target==='pharah'?3:0);
  assert.match(R.recList().special.reason,/长枪.*黑百合/);
  state.ally[1].hero='winston';
  assert.match(R.recList().special.reason,/对空/);
  state.ally[2].hero='ashe';
  assert.ok(!R.recList().special);
});

test('高续航仅在有对位证据时补禁疗，落后过多时不推',()=>{
  const {D,R,cfg}=setup(['lucio','mercy','sigma','ashe','genji'],['roadhog','cassidy','mei','moira','baptiste']);
  cfg.poolOnly=true;
  cfg.pool=['ana'];
  for(const [target,other,expected] of [[2,-1,true],[0,1,false],[2,-5,false]]){
    D.M=(id,b)=>id==='ana'?(b==='roadhog'?target:other):0;
    const {special}=R.recList();
    assert.equal(!!special,expected);
    if(expected) assert.match(special.reason,/高续航.*禁疗.*较低/);
  }
});

test('6v6 无本模式实测时不能由功能补出分数或人选',()=>{
  const {D,R}=setup([...grounded,'reinhardt'],[...flyers,'sigma']);
  D.useData({...D.DATA,counterMetaSource:{'5v5':'observed'}},'test');
  const result=R.recList();
  assert.equal(result.current.score,null);
  assert.equal(result.rows.length,0);
  assert.ok(!result.special && !result.preview);
});
