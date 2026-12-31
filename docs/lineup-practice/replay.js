'use strict';
// node docs/lineup-practice/replay.js [改前工作区]，默认仅打印，不写入审阅记录。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8').split(/\r?\n/).filter(x=>/^[56][TDS]\d+\|/.test(x));
const old=read('../lineup-review-48/preflight.txt'),blind=read('blind.txt');
const seen=new Set();
const env=require(path.resolve(process.argv[2] || path.join(__dirname,'../..'),'tests/load')).load({data:true,cfg:{poolOnly:false,role:'all'}});
const {OW,setLineup}=env, D=OW.data, R=OW.recommend;
assert.ok(D.initData());
for(const group of [old,blind]){
  assert.equal(group.length,48);
  for(const line of group){
    const [id,expect,a,b,task,role,map]=line.split('|');
    const ally=a.split(' '),enemy=b.split(' '),n=OW.cfg.slots=Number(id[0]);
    const key=[...ally].sort().join()+':'+[...enemy].sort().join();
    assert.ok(!seen.has(key),id);
    seen.add(key);
    assert.equal(D.H[ally[0]].role[0].toUpperCase(),id[1]);
    for(const team of [ally,enemy]){
      assert.equal(team.length,n);
      assert.equal(new Set(team).size,n);
      const roles=team.map(x=>D.H[x].role).sort();
      if(n===5) assert.equal(roles.join(),'damage,damage,support,support,tank');
      assert.ok(roles.filter(x=>x==='tank').length<=2);
    }
    const s=setLineup({ally,enemy,me:0});
    s.roleOverride=(group===old?map:role)||null;
    OW.cfg.map=group===old?'':map || '';
    if(OW.cfg.map) assert.ok(D.curMap(),id);
    const rec=R.recList(), extra=rec.special || rec.preview;
    const counters=enemy.flatMap(e=>R.countersFor(e).map(r=>r.h));
    const choices=[...rec.rows.map(r=>r.h),...counters,...(extra?[extra.h]:[])];
    const issue=expect==='护' && choices.some(h=>h.role!==D.H[ally[0]].role) ? '跨掉唯一职责' :
      expect==='限' && choices.length ? '超限' : '';
    const show=r=>r.h.cn+' '+R.scoreText(r.score);
    const extraText=extra?(rec.special?'专项 ':'手选 ')+show(extra)+' '+(extra.reason||''):'';
    const notes=rec.rows.map(r=>[r.practice,r.caution].filter(Boolean).map(t=>r.h.cn+' '+t).join('、')).filter(Boolean);
    const hint=[...notes,extraText,rec.mapHint,issue,rec.hint].filter(Boolean).join(' / ');
    const action=({stay:'留',consider:'考虑',go:'换'})[rec.level]||rec.verdict;
    console.log([id,expect,task,show(rec.current),action,rec.rows.map(show).join('、'),hint].join('|'));
  }
}
