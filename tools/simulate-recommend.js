'use strict';
// node tools/simulate-recommend.js
const assert=require('node:assert/strict');
const {load}=require('../tests/load');
const seed=20261230, rounds=1000;
// 可选：传入改前工作区，与同一批阵容逐局比对分数、完整综合榜和原留换判断。
const baseline=process.argv[2] && require(require('node:path').resolve(process.argv[2],'tests/load')).load({data:true,cfg:{poolOnly:false,role:'all'}});
if(baseline) assert.ok(baseline.OW.data.initData());
const audits=[];
const {OW,setLineup}=load({data:true,cfg:{poolOnly:false,role:'all'}});
const D=OW.data, R=OW.recommend;
assert.ok(D.initData());
const {H,HEROES}=D;
const ids=role=>HEROES.filter(h=>h.role===role).map(h=>h.id);
const byRole=Object.fromEntries(['tank','damage','support'].map(role=>[role,ids(role)]));
const percent=n=>(100*n/rounds).toFixed(1)+'%';
const report=['# 对位推荐模拟','',
  '数据批次 '+D.DATA.updated+'，随机种子 '+seed+'。每组 '+rounds+' 局，5v5 两组使用相同阵容。按职责随机抽取不重复英雄，5v5 为 1 重装、2 输出、2 支援，6v6 为双重装、双输出、双支援。随机标记自己，比较同职责候选，不限制个人英雄池。比例描述模拟建议的分布，无法推断实战胜率。','',
  '| 模式 | 继续使用 | 可以考虑换人 | 建议换人 | 触发第三格针对 |','|---|---:|---:|---:|---:|'];
const notes=[], examples=['','## 典型对位','','| 模式 | 对位 | 击杀净值 | 同场死亡净值 | 机制纠偏 | 综合分 |','|---|---|---:|---:|---:|---:|'];
for(const [slots,rank,label] of [[5,null,'5v5 全段位'],[5,7,'5v5 '+D.RANK_CN[7]],[6,null,'6v6 全段位']]){
  OW.cfg.slots=slots;
  D.setRank(rank);
  if(baseline){
    baseline.OW.cfg.slots=slots;
    baseline.OW.data.setRank(rank);
  }
  let state=seed;
  const rand=n=>Math.floor((state=state*16807%2147483647)/2147483647*n);
  const team=()=>Object.entries(byRole).flatMap(([role,list])=>{
    const pool=list.slice();
    return Array.from({length:role==='tank'?slots-4:2},()=>pool.splice(rand(pool.length),1)[0]);
  });
  // 另从每一对的综合分求平均，独立核对首选与留换阈值。
  const table=new Map();
  for(const {id:a} of HEROES) for(const {id:b} of HEROES){
    if(a===b) continue;
    const v=D.M(a,b);
    assert.ok(Number.isFinite(v) && v===-D.M(b,a),label+' '+a+' '+b);
    if(baseline) assert.equal(v,baseline.OW.data.M(a,b));
    table.set(a+'|'+b,v);
  }
  const counts={stay:0,consider:0,go:0,target:0};
  const audit={label,originalGo:0,softened:0,loss:0,visible:0,special:0,belowTwo:0,lower:0};
  for(let i=0;i<rounds;i++){
    const ally=team(),enemy=team(),me=rand(slots),mine=ally[me];
    setLineup({ally,enemy,me});
    const rec=R.recList();
    const avg=id=>{
      const others=enemy.filter(b=>b!==id);
      return others.reduce((s,b)=>s+table.get(id+'|'+b),0)/others.length;
    };
    const current=avg(mine), role=H[mine].role;
    const ranked=byRole[role].filter(id=>!ally.includes(id)).map(id=>({id,score:avg(id)}))
      .sort((a,b)=>b.score-a.score);
    const gain=ranked[0].score-current;
    const expected=gain<2-1e-9?'stay':current<=1e-9 && gain>=4-1e-9?'go':'consider';
    if(baseline){
      baseline.setLineup({ally,enemy,me});
      const old=baseline.OW.recommend.recList();
      const board=r=>JSON.stringify([r.current,...r.rows].map(x=>[x.h.id,x.score,x.target?.id]));
      assert.equal(board(rec),board(old));
      assert.equal(old.level,expected);
    }
    if(expected==='go') audit.originalGo++;
    if(rec.rows[0]?.caution) audit.loss++;
    if(rec.rows.some(x=>x.practice)) audit.visible++;
    if(rec.special){
      const p=rec.special;
      audit.special++;
      assert.ok(!rec.rows.some(x=>x.h.id===p.h.id) && p.h.role===role && !ally.includes(p.h.id));
      assert.ok(!p.missing.length && Math.abs(avg(p.h.id)-p.score)<1e-9 && p.score>=current-2-1e-9);
      if(p.score-current<2-1e-9) audit.belowTwo++;
      if(p.score<current) audit.lower++;
    }
    if(expected==='go' && rec.rows[0]?.caution){
      audit.softened++;
      assert.equal(rec.level,'consider');
    }else assert.equal(rec.level,expected);
    assert.ok(Math.abs(rec.current.score-current)<1e-9 && !rec.warning);
    const picks=ranked.filter(x=>x.score-current>=2-1e-9).slice(0,2);
    assert.deepEqual(Array.from(rec.rows.slice(0,2),r=>r.h.id),Array.from(picks,x=>x.id));
    for(const r of rec.rows){
      assert.ok(r.h.role===role && !ally.includes(r.h.id) && Math.abs(r.score-avg(r.h.id))<1e-9);
      if(r.target){
        assert.ok(r.score>=current-1e-9 && r.target.value>=6-1e-9);
        assert.ok(!rec.rows.slice(0,2).some(x=>x.good.some(p=>p.id===r.target.id)));
        counts.target++;
      }
    }
    counts[rec.level]++;
  }
  audits.push(audit);
  report.push('| '+label+' | '+Object.values(counts).map(percent).join(' | ')+' |');
  for(const [a,b] of [['mercy','widowmaker'],['lifeweaver','tracer'],['brigitte','tracer'],['zarya','dva']]){
    const values=[D.duelEdge(a,b),D.teamEdge(a,b),D.mechAdjust(a,b),D.M(a,b)];
    examples.push('| '+label+' | '+H[a].cn+' 对 '+H[b].cn+' | '+values.map(v=>v.toFixed(2)).join(' | ')+' |');
  }
  if(rank===7){
    const [a,b]=['bastion','venture'],w=D.DATA.nexon.tiers[8][a][b][1];
    notes.push('',D.rankText()+'档，'+H[a].cn+' 对 '+H[b].cn+' 的官网权重为 '+w.toFixed(3)+'，原始胜率 '+D.matchup(a,b).toFixed(1)+'%，收缩后的胜率为 '+(50+(D.matchup(a,b)-50)*w/(w+D.WR_PRIOR)).toFixed(2)+'%。');
  }
  if(slots===6){
    setLineup({ally:['dva','ana','ashe','tracer','mercy'],enemy:['widowmaker','mercy','winston','dva','ana','pharah']}).roleOverride='tank';
    const first=R.recList().rows[0];
    examples.push('','双坦示例，队友已有 D.Va，对面为黑百合、天使、温斯顿、D.Va、安娜、法老之鹰。重装首选为'+first.h.cn+'，平均分 '+first.score.toFixed(2)+'，搭档提示为「'+(first.duo?.text||'无')+'」。');
  }
}
report.push('','| 模式 | 原建议换人 | 降为考虑 | 首选损失功能 | 榜内标注 | 另列专项 | 其中提升不足 2 | 其中综合分更低 |',
  '|---|---:|---:|---:|---:|---:|---:|---:|',...audits.map(row=>'| '+Object.values(row).join(' | ')+' |'));
console.log([...report,...notes,...examples,'','在项目根目录运行 `node tools/simulate-recommend.js` 可复现。'].join('\n'));
