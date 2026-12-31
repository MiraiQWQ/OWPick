'use strict';
// node tools/simulate-recommend.js
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {load}=require('../tests/load');
const seed=20261230, games=[];
let fallback=0, cautious=0, blocked=0;
let state=seed, updated;
const rand=n=>Math.floor((state=state*16807%2147483647)/2147483647*n);
const out=path.join(__dirname,'../docs/recommend-1000');
const roles={tank:'重装',damage:'输出',support:'支援'};
for(const n of [5,6]){
  const {OW,setLineup,win}=load({data:true,cfg:{slots:n,poolOnly:false}});
  OW.data.initData();
  updated=win.OWPICK_DATA.updated;
  const {H,HEROES,M,relativeDuel}=OW.data;
  const cn=id=>H[id].cn;
  function team(){
    return Object.keys(roles).flatMap(role=>{
      const pool=HEROES.filter(h=>h.role===role);
      return Array.from({length:role==='tank'?n-4:2},()=>pool.splice(rand(pool.length),1)[0].id);
    });
  }
  // 独立按单项数据计算对照结果，避免用推荐函数自身作预期值。
  const pairs=new Map();
  function pair(a,b){
    const key=a+'/'+b;
    if(!pairs.has(key)){
      const v=a===b?0:M(a,b), d=relativeDuel(a,b)?.delta;
      assert.ok(Number.isFinite(v));
      pairs.set(key,{id:b,v,d,good:v>=3&&d>=5-1e-9,strong:v>=6&&d>=10-1e-9});
    }
    return pairs.get(key);
  }
  for(let i=0;i<500;i++){
    const ally=team(),enemy=team(),me=rand(n),mine=ally[me],role=H[mine].role;
    setLineup({ally,enemy,me,n});
    const res=OW.recommend.recList();
    // 同一局额外模拟当前英雄缺一项、缺两项，避开镜像的 0 分。
    const gaps=enemy.filter(id=>id!==mine).slice(0,2);
    OW.data.M=(a,b)=>a===mine && b===gaps[0]?null:M(a,b);
    const partial=OW.recommend.recList();
    assert.notEqual(partial.level,'go');
    assert.deepEqual(Array.from(partial.current.missing),[gaps[0]]);
    if(partial.current.score!==null) fallback++;
    if(partial.level==='consider') cautious++;
    OW.data.M=(a,b)=>a===mine && gaps.includes(b)?null:M(a,b);
    const insufficient=OW.recommend.recList();
    if(insufficient.current.score===null && !insufficient.rows.length) blocked++;
    OW.data.M=M;
    function score(id){
      const ps=enemy.map(b=>pair(id,b));
      return {id,pts:ps.reduce((sum,p)=>sum+Math.round(p.v*10),0),ps};
    }
    const current=score(mine);
    const ranked=HEROES.filter(h=>h.role===role&&!ally.includes(h.id)).map(h=>score(h.id)).sort((a,b)=>b.pts-a.pts);
    const old=ranked.filter(r=>r.pts-current.pts>=20*n).slice(0,3);
    const level=!old.length?'stay':current.pts<=0&&old[0].pts-current.pts>=40*n?'go':'consider';
    assert.equal(res.level,level);
    const covered=rs=>new Set(rs.flatMap(r=>r.ps.filter(p=>p.good).map(p=>p.id)));
    const seen=covered(old.slice(0,2));
    const hits=old.length<2?[]:ranked.slice(2).filter(r=>r.pts>=current.pts).flatMap(r=>r.ps.filter(p=>p.strong&&!seen.has(p.id)).map(p=>({r,p})));
    const best=hits.sort((a,b)=>b.p.v-a.p.v||b.r.pts-a.r.pts)[0];
    const expected=old.slice();
    if(best) expected[2]=best.r;
    assert.deepEqual(Array.from(res.rows,r=>r.h.id),Array.from(expected,r=>r.id));
    assert.equal(res.rows[2]?.target?.id,best?.p.id);
    assert.equal(OW.recommend.deskSummary().picks[2]?.target||'',best?cn(best.p.id):'');
    for(const [j,r] of res.rows.entries()){
      assert.ok(Math.abs(r.score-expected[j].pts/(10*n))<1e-8);
      assert.deepEqual(new Set(Array.from(r.good,p=>p.id)),covered([expected[j]]));
    }
    const info=r=>({hero:cn(r.id),score:+(r.pts/(10*n)).toFixed(3),good:[...covered([r])].map(cn)});
    games.push({round:games.length+1,n,role:roles[role],ally:ally.map(cn),enemy:enemy.map(cn),current:info(current),level,
      old:old.map(info),now:expected.map(info),before:covered(old).size,after:covered(expected).size,
      target:best?{hero:cn(best.r.id),enemy:cn(best.p.id),value:best.p.v,delta:+best.p.d.toFixed(2),gain:+((best.r.pts-current.pts)/(10*n)).toFixed(3)}:null});
  }
}
const stats=gs=>{
  const count=f=>gs.filter(f).length, t=gs.filter(g=>g.target);
  return [gs.length,count(g=>g.level==='stay'),count(g=>g.level==='consider'),count(g=>g.level==='go'),
    count(g=>g.old.length>=2),t.length,t.filter(g=>!g.old[2]).length,t.filter(g=>g.old[2]&&g.old[2].hero!==g.target.hero).length,
    t.filter(g=>g.target.gain<0).length,count(g=>g.after>g.before),count(g=>g.after<g.before)];
};
const groups=[['5v5',games.slice(0,500)],['6v6',games.slice(500)],['合计',games],...Object.values(roles).map(r=>[r,games.filter(g=>g.role===r)])];
const table=groups.map(([label,gs])=>'|'+[label,...stats(gs)].join('|')+'|').join('\n');
assert.equal(fallback,1000);
assert.equal(blocked,1000);
const targets=games.filter(g=>g.target);
const totals=stats(games);
const rate=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
const example=g=>g?'第 '+g.round+' 轮，使用'+g.current.hero+'，敌方为'+g.enemy.join('、')+'。原推荐为'+g.old.map(x=>x.hero).join('、')+'。新第三格为'+g.target.hero+'，针对'+g.target.enemy+'，单项分 +'+g.target.value+'，互杀占比高出 '+g.target.delta+' 个百分点。平均分从当前英雄的 '+g.current.score+' 变为 '+g.now[2].score+'。':'无此类样本';
const report=`# OWPick 推荐模拟 · 1,000 轮

项目数据日期 ${updated}。每轮生成一套双方完整阵容，比较原综合前三和新第三格。这里只检查推荐逻辑，无法推断胜率。

## 主要结果

- 1,000 轮中有 ${totals[4]} 轮满足两名综合推荐的条件，${targets.length} 轮出现强针对，占可触发轮次的 ${rate(targets.length,totals[4])}。其中 ${totals[6]} 轮补上空位，${totals[7]} 轮替换原第三名，另有 ${targets.length-totals[6]-totals[7]} 轮仅增加针对标记。
- 与原推荐相比，${totals[9]} 轮覆盖更多敌人，${totals[10]} 轮覆盖更少，其他轮次覆盖人数不变。覆盖按所有推荐英雄能明显克制的敌人去重计算。
- ${targets.filter(g=>g.target.gain<2).length} 次针对选择比当前英雄提升不足 2 分，其中 ${totals[8]} 次平均分低于当前英雄。针对选择只表示局部优势。
- 另对每局当前英雄分别遮去一项和两项非镜像分数。缺一项时 ${fallback} 局仍可比较，${cautious} 局提示考虑换人，0 局建议换人。缺两项时 ${blocked} 局停止比较。
- 全部通过职责、队友占用、前两名、留换等级、双倍门槛、目标去重、单项最优、综合回退和悬浮窗目标一致性检查。

|分组|轮数|继续|考虑|建议换|有前两名|强针对|补空位|替换第三|低于当前|覆盖增加|覆盖减少|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
${table}

模式和职责是同一批数据的两种分组。低于当前只统计强针对选择。

## 逐局示例

${example(targets.find(g=>g.after>g.before&&g.target.gain>=2))}

${example(targets.find(g=>g.target.gain<2))}

## 模拟方法

随机种子 ${seed}。两种模式各 500 轮，5v5 每队 1 重装、2 输出、2 支援，6v6 每队各职责 2 人。各职责内均匀抽取，队内不重复，允许双方同英雄。随机指定我方一人，按当前职责推荐，关闭英雄池限制。样本不代表真实出场率、玩家水平或地图分布。

综合项平均提升至少 2 分。已有两名综合推荐时，从其余候选中只找前两名均未明显克制的敌人，要求单项至少 +6 且互杀占比高于同职责平均至少 10 个百分点。按单项分、平均分依次择优，平均分不得低于当前英雄。没有强针对则沿用原综合第三名，分数不足时留空。

在项目根目录运行 node tools/simulate-recommend.js 可复现。逐轮记录见 [rounds.json](rounds.json)。
`;
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'report.md'),report);
fs.writeFileSync(path.join(out,'rounds.json'),JSON.stringify(games,null,2));
console.log({fallback,cautious,blocked});
console.log(table,targets.filter(g=>g.target.gain<2).length);
