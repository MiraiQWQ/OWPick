'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');

const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

test('按所选段位读取真实韩服对阵胜率，核对死神对黑百合与跨段位加权合并',()=>{
  const {OW}=load({data:true,cfg:{slots:5,rankLo:null,rankHi:null}});
  assert.equal(OW.data.initData(),true);
  const D=OW.data;
  // 全段位（tier 0）
  near(D.matchup('reaper','widowmaker'),51.1,0.06);
  // 白金(3→tier 4) 51.4%、翡翠(4→tier 5) 51.5%、钻石(5→tier 6) 53.9%
  for(const [rank,expected] of [[3,51.4],[4,51.5],[5,53.9]]){
    D.setRank(rank);
    near(D.matchup('reaper','widowmaker'),expected,0.06);
    near(D.M('reaper','widowmaker'),-D.M('widowmaker','reaper'));
  }
  // 跨段位按官网权重合并，不简单平均，且倒序区间等价
  const tiers=D.DATA.nexon.tiers;
  const sumW=[4,5,6].reduce((s,i)=>s+tiers[i].reaper.widowmaker[1],0);
  const sumWin=[4,5,6].reduce((s,i)=>s+tiers[i].reaper.widowmaker[0],0);
  const expectedMerged=sumWin/sumW*100;
  D.setRank(3,5);
  near(D.matchup('reaper','widowmaker'),expectedMerged);
  near(D.M('reaper','widowmaker'),D.WR_WEIGHT*D.wrEdge('reaper','widowmaker')+D.DUEL_WEIGHT*D.duelEdge('reaper','widowmaker'));
  near(D.M('reaper','widowmaker'),-D.M('widowmaker','reaper'));
  // 按职责双向去基线后，验证全部经典对位与消除英雄基线偏差
  D.setRank(5);
  for(const hitscan of ['ashe','echo','cassidy','soldier-76','widowmaker']){
    assert.ok(D.M(hitscan,'pharah')>0,hitscan+' 应好打法老之鹰');
    near(D.M(hitscan,'pharah'),-D.M('pharah',hitscan));
  }
  assert.ok(D.M('junkrat','pharah')<0,'狂鼠应难打法老之鹰');
  assert.ok(D.M('venture','pharah')<0,'探奇应难打法老之鹰');
  assert.ok(D.M('winston','widowmaker')>D.M('zarya','widowmaker'),'温斯顿对黑百合应优于查莉娅');
  assert.ok(D.M('wrecking-ball','widowmaker')>D.M('junker-queen','widowmaker'),'破坏球对黑百合应优于渣客女王');
  // 消除天使/禅雅塔/金驭的英雄平时基线偏移：全员均分接近 0，且所有 55x54 对位严格正反对称
  for(const id of ['mercy','zenyatta','moira','domina']){
    const vals=D.HEROES.filter(h=>h.id!==id).map(h=>D.M(id,h.id));
    const avg=vals.reduce((s,v)=>s+v,0)/vals.length;
    assert.ok(Math.abs(avg)<1.2,`${id} 双向去基线后全员均分应接近 0，实际 ${avg}`);
  }
  for(let i=0;i<D.HEROES.length;i++) for(let j=i+1;j<D.HEROES.length;j++){
    const a=D.HEROES[i].id, b=D.HEROES[j].id;
    near(D.wrEdge(a,b),-D.wrEdge(b,a),1e-8);
    near(D.duelEdge(a,b),-D.duelEdge(b,a),1e-8);
    near(D.M(a,b),-D.M(b,a),1e-8);
  }
  D.setRank(5,3);
  near(D.matchup('reaper','widowmaker'),expectedMerged);
  // 6v6 无数据，绝不退回 5v5 或全段位
  OW.cfg.slots=6;
  assert.equal(D.matchup('reaper','widowmaker'),null);
  assert.equal(D.M('reaper','widowmaker'),null);
  assert.match(D.matchupSource(),/6v6 · 数据不足/);
});

test('跨段位缺任一档或无韩服数据时返回 null，不用全段位或旧矩阵兜底',()=>{
  const {OW}=load({cfg:{slots:5,rankLo:null,rankHi:null}});
  const D=OW.data;
  const heroes=[
    {id:'a',en:'A',cn:'甲',role:'damage'},
    {id:'b',en:'B',cn:'乙',role:'support'},
  ];
  // 故意填旧矩阵 +5，但韩服数据只给部分段位
  const tiers=Array.from({length:9},()=>({}));
  tiers[0]={a:{b:[60,100]},b:{a:[40,100]}};
  tiers[4]={a:{b:[52,100]},b:{a:[48,100]}}; // 白金 52%，权重 100
  tiers[5]={a:{b:[180,300]},b:{a:[120,300]}}; // 翡翠 60%，权重 300 → 合并应为 (52+180)/400 = 58%，非简单平均 56%
  // tier 6（钻石）有意缺失
  const data={
    updated:'2026-12-31',
    heroes,
    matrix:[[null,5],[-5,null]],
    nexon:{source:'https://overwatch.nexon.com/hero/rate/reaper',season:'test',date:'2026-12-31',tiers},
  };
  assert.equal(D.useData(data,'test'),true);
  D.setRank(3,4);
  near(D.matchup('a','b'),58);
  near(D.matchup('b','a'),42);
  // 选中包含缺失的钻石档：不得退回全段位或跳过钻石
  D.setRank(5);
  assert.equal(D.matchup('a','b'),null);
  assert.equal(D.M('a','b'),null);
  D.setRank(3,5);
  assert.equal(D.matchup('a','b'),null);
  // 无 nexon 字段时不得退回旧 matrix（+5）
  const noNexon={updated:'2026-12-31',heroes,matrix:[[null,5],[-5,null]]};
  assert.equal(D.useData(noNexon,'no-nexon'),true);
  D.setRank(null);
  assert.equal(D.matchup('a','b'),null);
  assert.equal(D.M('a','b'),null);
});
