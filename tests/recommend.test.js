'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, plain} = require('./load.js');

const HEROES = [
  ['t1', 'tank'], ['t2', 'tank'], ['t3', 'tank'],
  ['d1', 'damage'], ['d2', 'damage'], ['d3', 'damage'], ['d4', 'damage'],
  ['s1', 'support'], ['s2', 'support'], ['s3', 'support'],
].map(([id, role]) => ({id, en: id.toUpperCase(), cn: '假' + id, role}));
const N = HEROES.length, I = Object.fromEntries(HEROES.map((h, i) => [h.id, i]));
const empty = () => HEROES.map(() => HEROES.map(() => null));

/** 造假数据。counter / counter6：[[a, b, 分]]，a 克 b 多少，b 就被克多少（和真实数据一样正反相反）；
   syn：[[a, b, 分]]，两边对称；stats：{'5v5': {id: {wr}}}；maps：地图数组 */
function fakeData({counter = [], counter6 = null, syn = null, stats = null, rankStats = null, maps = []} = {}){
  const anti = list => { const m = empty(); for(const [a, b, v] of list){ m[I[a]][I[b]] = v; m[I[b]][I[a]] = -v; } return m; };
  const d = {updated: '2000-01-01', heroes: HEROES.map(h => ({...h})), matrix: anti(counter), maps};
  if(counter6) d.matrix6 = anti(counter6);
  if(syn){ d.synergy = empty(); for(const [a, b, v] of syn){ d.synergy[I[a]][I[b]] = v; d.synergy[I[b]][I[a]] = v; } }
  if(stats) d.stats = stats;
  if(rankStats) d.rankStats = rankStats;
  return d;
}

function fixture(score,others, cfg={}){
  const {OW,setLineup}=load({cfg:{slots:5,role:'all',...cfg}});
  const counter=[score,...others].map((v,i)=>['d'+(i+1),'s1',v]);
  OW.data.useData(fakeData({counter,counter6:[['d1','s1',5]]}),'test');
  setLineup({ally:['d1'],me:0,enemy:['s1']});
  return {R:OW.recommend,OW,setLineup};
}
test('提升不足 2 分不列出，最多展示前三名',()=>{
  assert.equal(fixture(-4,[-2.1]).R.recList().rows.length,0);
  const {R}=fixture(-1.5,[.5,.4,6]);
  assert.deepEqual(plain(R.recList().rows.map(r=>r.h.id)),['d4','d2']);
  assert.ok(!R.deskSummary().lines.some(l=>l.includes('假d2')),'悬浮窗不显示综合前三名');
});
test('对位按强弱排序，镜像算平，缺两项以上不参与换人',()=>{
  const {R,OW,setLineup}=fixture(-3,[4]);
  const data=fakeData({counter:[['d1','s1',-3],['d1','s2',3],['d1','s3',-8],['d2','s1',9]]});
  const m=empty();
  m[I.s1][I.d1]=[55,50,500];
  m[I.s3][I.d1]=[67,50,350];
  m[I.s2][I.d1]=[33,50,410];
  m[I.d2][I.s2]=[55,50,310];
  m[I.d1][I.s2]=[60,50,420];
  data.counterMeta={'5v5':m};
  data.counterMetaSource={'5v5':'observed'};
  assert.ok(OW.data.useData(data,'test'));
  setLineup({ally:['d1'],me:0,enemy:['s1','s2','s3','d1']});
  const {current,rows}=R.recList();
  assert.equal(current.score,-2);
  assert.deepEqual(plain(current.bad.map(p=>p.id)),['s3','s1']);
  assert.deepEqual(plain(current.good.map(p=>p.id)),['s2']);
  assert.equal(rows.length,0);
});
test('个人池、队友占用与模式切换',()=>{
  const {R,OW,setLineup}=fixture(-5,[8,6,4],{poolOnly:true,pool:['d3','d4']});
  setLineup({ally:['d1','d3'],me:0,enemy:['s1']});
  assert.deepEqual(plain(R.recList().rows.map(r=>r.h.id)),['d4']);
  OW.cfg.slots=6;
  assert.equal(R.recList().current.score,5);
  assert.equal(R.recList().rows.length,0);
});
for(const slots of [5,6]) test(slots+'v'+slots+' 真实数据轮换阵容，对照原始矩阵验证推荐',()=>{
  const {OW,setLineup,win}=load({data:true,cfg:{slots}});
  OW.data.initData();
  const {heroes,matrix,matrix6}=win.OWPICK_DATA;
  for(let i=0;i<heroes.length;i++){
    const ids=Array.from({length:slots},(_,j)=>(i+j+1)%heroes.length);
    setLineup({ally:[heroes[i].id],me:0,enemy:ids.map(j=>heroes[j].id),n:slots});
    const scores=heroes.map((h,k)=>ids.reduce((s,j)=>s+(k===j?0:Math.round(10*((slots===6?matrix6[k][j]:null)??matrix[k][j]))),0));
    const expected=heroes.map((h,k)=>k).filter(k=>heroes[k].role===heroes[i].role &&
      scores[k]-scores[i]>=20*slots).sort((a,b)=>scores[b]-scores[a]).slice(0,3);
    const r=OW.recommend.recList();
    const level=!expected.length?'stay':scores[i]<=0 && scores[expected[0]]-scores[i]>=40*slots?'go':'consider';
    assert.equal(r.level,level);
    const top=expected.slice(0,2).map(k=>heroes[k].id);
    assert.deepEqual(plain(r.rows.slice(0,2).map(x=>x.h.id)),plain(top));
    const covered=new Set(r.rows.slice(0,2).flatMap(x=>x.good.map(p=>p.id)));
    const hits=top.length<2?[]:heroes.filter(h=>h.role===heroes[i].role && scores[heroes.indexOf(h)]>=scores[i] && h!==heroes[i] && !top.includes(h.id))
      .flatMap(h=>OW.recommend.evaluate(h,ids.map(j=>heroes[j].id)).good
        .filter(p=>!covered.has(p.id) && p.value>=6 && p.mine.delta>=10-1e-9)
        .map(p=>({h,p}))).sort((a,b)=>b.p.value-a.p.value || scores[heroes.indexOf(b.h)]-scores[heroes.indexOf(a.h)]);
    assert.equal(r.rows[2]?.target?.id,hits[0]?.p.id);
    assert.equal(r.rows[2]?.h.id,hits[0]?.h.id ?? heroes[expected[2]]?.id);
  }
});

for(const [score,best,level] of [
  [-4,-2.1,'stay'],[-1,1,'consider'],[-1,2.9,'consider'],
  [0,4,'go'],[-1.4,4,'go'],[0.1,4.1,'consider'],[1,7,'consider']
]) test('当前 '+score+'，最佳 '+best+' → '+level,()=>{
  const {R}=fixture(score,[best]);
  assert.equal(R.recList().level,level);
  assert.equal(R.deskSummary().level,level);
  assert.equal(R.deskSummary().verdict,R.recList().verdict);
});

test('对位指数与互杀占比必须同时达标，按模式使用各自原始占比',()=>{
  const {OW,setLineup,R}=fixture(-3,[4]);
  const data=fakeData({counter:[['d1','s1',-3],['d1','s2',2.9],['d1','s3',8]],
    counter6:[['d1','s1',-3]]});
  const five=empty(),six=empty();
  five[I.s1][I.d1]=[50,49,1027];
  five[I.d1][I.s1]=[49,51,1138];
  five[I.d1][I.s2]=[90,50,500];
  five[I.d1][I.s3]=[80,50,0];
  five[I.s2][I.d1]=[46,50,210];
  six[I.s2][I.d1]=[50,50,210];
  six[I.s1][I.d1]=[55,49,320];
  data.counterMeta={'5v5':five,'6v6':six};
  data.counterMetaSource={'5v5':'observed','6v6':'observed'};
  assert.ok(OW.data.useData(data,'test'));
  setLineup({ally:['d1'],me:0,enemy:['s1','s2','s3']});
  const c=R.recList().current;
  assert.equal(c.bad.length+c.good.length,0);
  assert.equal(c.matchups[0].enemy.share,50);
  assert.equal(c.matchups[0].mine.share,49);
  OW.cfg.slots=6;
  assert.equal(R.recList().current.bad[0].enemy.share,55);
  assert.match(R.deskSummary().lines.join(' '),/假s1 55%/);
});

test('同一英雄合并多个克制目标，按平均分排序并同步悬浮窗',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:5}});
  OW.data.initData();
  setLineup({ally:['tracer','ashe'],me:0,enemy:['roadhog','pharah','junkrat','ana','kiriko']});
  const {rows,current}=OW.recommend.recList();
  assert.deepEqual(plain(rows.map(r=>r.h.id)),['echo','emre','genji']);
  assert.deepEqual(plain(rows[0].good.map(p=>p.id)),['roadhog','pharah','junkrat']);
  assert.ok(current.bad.some(p=>p.id==='junkrat'));
  const {picks,hero}=OW.recommend.deskSummary();
  assert.equal(hero,'猎空 -2.2');
  assert.equal(picks.length,3);
  assert.equal(picks[2].target,'');
  assert.equal(picks[0].good,'路霸、法老之鹰、狂鼠');
  assert.equal(picks[0].score,'+3.9');
  assert.equal(picks[0].bad,'暂无');
});
test('继续使用时不推荐低收益替代英雄',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:5,poolOnly:true,pool:['cassidy','ana','bastion']}});
  OW.data.initData();
  setLineup({ally:['ashe','bastion'],me:0,enemy:['pharah']});
  const r=OW.recommend.recList();
  assert.equal(r.level,'stay');
  assert.equal(r.rows.length,0);
  assert.equal(OW.recommend.deskSummary().picks.length,0);
  setLineup({ally:['ashe'],me:0,enemy:[]});
  assert.equal(OW.recommend.recList().rows.length,0);
});
test('只针对未覆盖的飞天猫，保留历史标记并同步悬浮窗',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:5}});
  OW.data.initData();
  const state=setLineup({ally:['tracer','ashe'],me:0,enemy:['roadhog','pharah','junkrat','ana','jetpack-cat']});
  state.ally[0].manual=true;
  const {rows}=OW.recommend.recList();
  assert.equal(rows[2].h.id,'cassidy');
  assert.equal(rows[2].target.id,'jetpack-cat');
  assert.equal(OW.recommend.deskSummary().picks[2].target,'飞天猫');
  OW.history.histNewShot(true);
  OW.history.noteMe();
  assert.equal(OW.history.hist.games[0].shots[0][2].results[3][4],'jetpack-cat');
});

test('单敌查询复用双门槛，按高出均值幅度再按对位分排序，遵守职责、占用和池限制',()=>{
  const {OW,R,setLineup}=fixture(0,[3,7,5]);
  OW.data.relativeDuel=id=>({delta:id==='d2'?6:5});
  const ids=()=>plain(R.countersFor('s1').map(x=>x.h.id));
  assert.deepEqual(ids(),['d2','d3','d4']);
  OW.cfg.poolOnly=true;
  OW.cfg.pool=['d2','d4','t1'];
  setLineup({ally:['d1','d2'],me:0,enemy:['s1']});
  assert.deepEqual(ids(),['d4']);
  OW.data.relativeDuel=()=>({delta:4.99});
  assert.deepEqual(ids(),[]);
  OW.data.relativeDuel=()=>({delta:20});
  OW.data.M=()=>2.9;
  assert.deepEqual(ids(),[]);
});

test('强针对可与当前同分，低 0.1 分就回退，留换不变',()=>{
  const {OW,R,setLineup}=fixture(0,[5,4,6]);
  OW.data.relativeDuel=id=>({delta:id==='d4'?10:0});
  setLineup({ally:['d1'],me:0,enemy:['s1','s2']});
  let other=-6;
  OW.data.M=(a,b)=>b==='s1'?({d1:0,d2:5,d3:4,d4:6})[a]:a==='d4'?other:0;
  assert.equal(R.recList().rows[2].target.id,'s1');
  assert.equal(R.deskSummary().picks[2].note,'仅针对 假s1');
  assert.equal(R.recList().level,'consider');
  other=-6.2;
  assert.equal(R.recList().rows.length,2);
  assert.equal(R.recList().level,'consider');
});

for(const gap of ['d1','d2']) test(gap+' 缺一项按已知平均，当前或首选缺分都只考虑换人',()=>{
  const {OW,R,setLineup}=fixture(-4,[4]);
  OW.data.M=(a,b)=>b==='s2' && a===gap ? null : ({d1:-4,d2:4})[a];
  OW.data.relativeDuel=(a,b)=>({delta:a==='s1' && b==='d1'?5:0});
  setLineup({ally:['d1'],me:0,enemy:['s1','s2']});
  const {current,rows,level}=R.recList(), summary=R.deskSummary();
  assert.equal(current.score,-4);
  assert.equal(rows[0].score,4);
  assert.equal(level,'consider');
  assert.equal(summary.level,'consider');
  assert.equal(gap==='d1'?summary.warning:summary.picks[0].missing,'缺对 假s2 数据');
  assert.match(summary.picks[0].note,/暂无单一硬克，但对敌方整体更占优 · 可避开 假s1 的克制/);
  assert.equal(R.evaluate(OW.data.H[gap],['s2']).score,null);
});

test('缺失的对位不能宣称避开克制，缺两项不能比较',()=>{
  const {OW,R,setLineup}=fixture(-4,[4],{poolOnly:true,pool:['d2']});
  OW.data.M=(a,b)=>a==='d1'?-4:a==='d2'&&b==='s2'?4:null;
  OW.data.relativeDuel=()=>({delta:5});
  setLineup({ally:['d1'],me:0,enemy:['s1','s2']});
  const pick=R.deskSummary().picks[0];
  assert.doesNotMatch(pick.note,/假s1/);
  assert.match(pick.note,/可避开 假s2/);
  setLineup({ally:['d1'],me:0,enemy:['s1','s2','s3']});
  assert.equal(R.recList().rows.length,0);
  assert.match(R.deskSummary().warning,/缺对 假s1、假s3 数据/);
});
