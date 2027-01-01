'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load}=require('./load');

const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

test('按所选段位读取真实韩服对阵胜率，核对死神对黑百合与跨段位加权合并',()=>{
  const {OW}=load({data:true,cfg:{slots:5,rankLo:null,rankHi:null}});
  assert.equal(OW.data.initData(),true);
  const D=OW.data;
  // 用当天原始记录验证全段位和所有单档，避免把某一天的胜率当成常量。
  const tiers=D.DATA.nexon.tiers;
  for(let i=0;i<=8;i++){
    D.setRank(i===0 ? null : i-1);
    const [wins,weight]=tiers[i].reaper.widowmaker;
    near(D.matchup('reaper','widowmaker'),wins/weight*100);
    near(D.M('reaper','widowmaker'),-D.M('widowmaker','reaper'));
  }
  // 跨段位按官网权重合并，倒序区间等价
  const sumW=[4,5,6].reduce((s,i)=>s+tiers[i].reaper.widowmaker[1],0);
  const sumWin=[4,5,6].reduce((s,i)=>s+tiers[i].reaper.widowmaker[0],0);
  const expectedMerged=sumWin/sumW*100;
  D.setRank(3,5);
  near(D.matchup('reaper','widowmaker'),expectedMerged);
  near(D.M('reaper','widowmaker'),D.WR_WEIGHT*D.wrEdge('reaper','widowmaker')+D.DUEL_WEIGHT*D.duelEdge('reaper','widowmaker')+D.TEAM_WEIGHT*D.teamEdge('reaper','widowmaker'));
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
  // 6v6 使用本模式全段位实测，不受 5v5 段位影响
  OW.cfg.slots=6;
  assert.equal(D.matchup('reaper','widowmaker'),null);
  const six=D.M('reaper','widowmaker');
  assert.ok(Number.isFinite(six));
  D.setRank(null);
  assert.equal(D.M('reaper','widowmaker'),six);
  assert.match(D.matchupSource(),/6v6 · 全段位实测/);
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
  tiers[0]={a:{b:[47,100]},b:{a:[53,100]}};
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
  // 独立样本区分全段位、白金和翡翠，验证单档映射和切回全段位。
  for(const [rank,expected] of [[null,47],[3,52],[4,60],[null,47]]){
    D.setRank(rank);
    near(D.matchup('a','b'),expected);
    near(D.matchup('b','a'),100-expected);
  }
  D.setRank(3,4);
  near(D.matchup('a','b'),58);
  near(D.matchup('b','a'),42);
  near(D.wrEdge('a','b'),6.4); // 32 / (400+100)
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

function twoHeroes(){
  const heroes=['mercy','test'].map(id=>({id,role:'support',cn:id,en:id}));
  const matrix=[[null,9],[-9,null]];
  return {heroes,matrix,matrix6:matrix,updated:'2026-12-31',
    counterMetaSource:{'5v5':'observed','6v6':'observed'},
    counterMeta:{'5v5':[[null,[20,60,300]],[[60,30,100],null]],
                 '6v6':[[null,[30,40,400]],[[20,60,500],null]]}};
}
test('对位击杀与同场死亡使用各自模式双向份额、最小样本数，天使仅缩放击杀',()=>{
  const {OW}=load(),D=OW.data, data=twoHeroes();
  assert.ok(D.useData(data,'test'));
  const a='mercy',b='test';
  for(const slots of [5,6,5]){
    OW.cfg.slots=slots;
    const team=slots===5 ? (60/90-.5)*50 : -10;
    const duel=slots===5 ? -1.25 : 1;
    near(D.teamEdge(a,b),team); near(D.duelEdge(a,b),duel);
    assert.equal(D.teamStats(a,b).share,slots===5?60:40);
    assert.equal(D.relativeDuel(a,b).share,slots===5?20:30);
    near(D.M(a,b),.75*duel+.5*team);
    for(const f of [D.M,D.teamEdge,D.duelEdge]) assert.equal(f(a,b),-f(b,a));
  }
  assert.match(D.matchupSource(),/暂缺韩服数据（仅对位击杀 \+ 同场死亡）/);
  D.setRank(7);
  assert.equal(D.M(a,b),null);
  OW.cfg.slots=6;
  for(const [row,d,t] of [[[null,60,100],false,true],[[20,null,100],true,false],[[20,60,0],false,false],[null,false,false]]){
    data.counterMeta['6v6'][1][0]=row;
    assert.ok(D.useData(data,'changed'));
    assert.equal(D.teamEdge(a,b)!=null,t);
    assert.equal(D.duelEdge(a,b)!=null,d);
    assert.equal(D.M(a,b)!=null,d);
    if(d) near(D.M(a,b),.75*D.duelEdge(a,b));
  }
});
test('宗师权重 0.1 的 100% 原值完整保留，收缩后不足 0.05 分，指定区间缺档不给分',()=>{
  const {OW}=load(),D=OW.data,data=twoHeroes(),a='mercy',b='test';
  const tiers=Array.from({length:9},()=>({}));
  tiers[8]={[a]:{[b]:[.1,.1]},[b]:{[a]:[0,.1]}};
  data.nexon={source:'https://overwatch.nexon.com/hero/rate/reaper',date:data.updated,tiers};
  assert.ok(D.useData(data,'test'));
  const fallback=OW.recommend.evaluate(D.H[a],[b]).matchups;
  assert.match(D.matchupSource(fallback),/暂缺韩服数据/);
  near(D.M(a,b),.75*D.duelEdge(a,b)+.50*D.teamEdge(a,b));
  D.setRank(6,7);
  assert.equal(D.M(a,b),null);
  D.setRank(7);
  assert.equal(D.matchup(a,b),100);
  near(D.wrEdge(a,b),5/100.1);
  assert.equal(D.wrEdge(a,b),-D.wrEdge(b,a));
  assert.equal(D.M(a,b),-D.M(b,a));
  data.counterMeta['5v5'][1][0][0]=null;
  assert.ok(D.useData(data,'missing kills'));
  near(D.M(a,b),D.wrEdge(a,b)+.4*D.teamEdge(a,b));
});
test('真实全段位、宗师与 6v6 全表逐项严格对称',()=>{
  const {OW}=load({data:true}),D=OW.data; D.initData();
  for(const [n,rank] of [[5,null],[5,7],[6,7]]){
    OW.cfg.slots=n; D.setRank(rank);
    for(const {id:a} of D.HEROES) for(const {id:b} of D.HEROES){
      if(a>=b) continue;
      for(const f of [D.M,D.teamEdge,D.duelEdge,...(n===5?[D.wrEdge]:[])]){
        const v=f(a,b);
        assert.ok(Number.isFinite(v) && v===-f(b,a),a+' '+b);
      }
    }
  }
});
