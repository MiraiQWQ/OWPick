'use strict';
// 项目根目录运行 node docs/lineup-review-48/replay.js，默认只打印结果，不覆盖审阅记录。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {load}=require('../../tests/load');
const {OW,setLineup}=load({data:true,cfg:{slots:5,role:'all',poolOnly:false,rankLo:null,rankHi:null}});
const D=OW.data,R=OW.recommend;
assert.ok(D.initData());
const rows=fs.readFileSync(path.join(__dirname,'preflight.txt'),'utf8').split(/\r?\n/).filter(x=>/^[56][TDS]\d+\|/.test(x));
assert.equal(rows.length,48);
const results=rows.map(line=>{
  const [id,expect,allies,enemies,focus,reason,override]=line.split('|');
  const n=OW.cfg.slots=Number(id[0]),ally=allies.split(' '),enemy=enemies.split(' '),mine=ally[0];
  for(const team of [ally,enemy]){
    assert.equal(team.length,n);
    assert.equal(new Set(team).size,n);
    const roles=team.map(x=>D.H[x].role).sort();
    if(n===5) assert.equal(roles.join(), 'damage,damage,support,support,tank');
    assert.ok(roles.filter(x=>x==='tank').length<=2);
  }
  assert.equal(D.H[mine].role[0].toUpperCase(),id[1]);
  assert.ok(enemy.includes(focus));
  const s=setLineup({ally,enemy,me:0,n});
  s.roleOverride=override||null;
  const rec=R.recList();
  const summarize=r=>({
    hero:r.h.id,score:r.score,target:r.target?.id,tag:r.duo?.text,missing:r.missing,
    values:Object.fromEntries(r.matchups.map(p=>[p.id,p.value]))
  });
  const picks=rec.rows.map(summarize);
  const current=summarize(rec.current);
  const replaceable=D.HEROES.filter(h=>!ally.includes(h.id)&&(rec.role==='all'||h.role===rec.role)
    && !(n===6&&h.role==='tank'&&ally.slice(1).filter(x=>D.H[x].role==='tank').length>=2));
  const all=replaceable.map(h=>summarize(R.evaluate(h,enemy))).filter(x=>x.score!=null).sort((a,b)=>b.score-a.score);
  return {id,expect,ally,enemy,focus,reason,override,role:rec.role,level:rec.level,verdict:rec.verdict,hint:rec.hint,
    current,picks,all,focusCounters:R.countersFor(focus).map(({h})=>h.id)};
});
// 以下为揭晓后的对照实验，不计入 48 局。
function extraChecks(){
  const get=id=>results.find(x=>x.id===id);
  function run(id,mine,ally,override){
    const x=get(id);
    OW.cfg.slots=x.ally.length;
    setLineup({ally:[mine,...ally],enemy:x.enemy,me:0,n:x.ally.length}).roleOverride=override;
    const r=R.recList();
    return {mine,role:r.role,level:r.level,score:r.current.score,hint:r.hint,picks:r.rows.map(t=>t.h.id)};
  }
  const solo=D.HEROES.filter(h=>h.role==='support').map(({id})=>{
    const team=get('6S6').ally.slice(1);
    return {open:run('6S6',id,team,'all'),normal:run('6S6',id,team,null)};
  });
  const pairs=[
    ['5S6',['lucio','zarya','ashe','soldier-76']],
    ['6S5',['lucio','reinhardt','ramattra','ashe','soldier-76']],
    ['6D6',['tracer','genji','winston','dva','ana']]
  ].map(([id,team])=>{
    const x=get(id), test=other=>run(id,x.ally[0],other,x.override||null);
    return {id,team,original:test(x.ally.slice(1)),changed:test(team)};
  });
  return {solo,pairs};
}
if(process.argv.includes('--checks')){
  console.log(JSON.stringify(extraChecks()));
}else if(process.argv.includes('--json')){
  console.log(JSON.stringify({updated:D.DATA.updated,names:Object.fromEntries(D.HEROES.map(h=>[h.id,h.cn])),results}));
}else for(const x of results){
  const display=r=>D.H[r.hero].cn+' '+r.score.toFixed(2)+(r.target?'(针对'+D.H[r.target].cn+')':'');
  console.log(x.id,x.expect,display(x.current),x.verdict,x.picks.map(display).join(' / '));
}
