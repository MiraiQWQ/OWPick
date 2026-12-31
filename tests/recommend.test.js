'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, plain} = require('./load.js');

const HEROES = [
  ['t1', 'tank'], ['t2', 'tank'], ['t3', 'tank'],
  ['d1', 'damage'], ['d2', 'damage'], ['d3', 'damage'], ['d4', 'damage'],
  ['s1', 'support'], ['s2', 'support'], ['s3', 'support'],
].map(([id, role]) => ({id, en: id.toUpperCase(), cn: '假' + id, role}));
const I = Object.fromEntries(HEROES.map((h, i) => [h.id, i]));
const empty = () => HEROES.map(() => HEROES.map(() => null));

/** 造假数据：deltas 为 [[a, b, 目标净差]]（反解先验收缩前的胜率，隔离留换阈值测试），写入全部 9 档 Nexon 对阵表 */
function fakeData({deltas = [], byTier = null, maps = []} = {}){
  const buildTier = list => {
    const t = Object.fromEntries(HEROES.map(h => [h.id, {}]));
    for(const [a, b, v, w = 100] of list){
      const wins = w/2 + v*(w+100)/100;
      t[a][b] = [wins, w];
      t[b][a] = [w - wins, w];
    }
    return t;
  };
  const tiers = Array.from({length: 9}, (_, i) => buildTier(byTier ? (byTier[i] || []) : deltas));
  return {
    updated: '2026-12-31',
    heroes: HEROES.map(h => ({...h})),
    matrix: empty(),
    maps,
    nexon: {source: 'https://overwatch.nexon.com/hero/rate/reaper', season: 'test', date: '2026-12-31', tiers},
  };
}

function fixture(score, others, cfg = {}){
  const {OW, setLineup} = load({cfg: {slots: 5, role: 'all', ...cfg}});
  const deltas = [score, ...others].map((v, i) => ['d' + (i + 1), 's1', v]);
  assert.equal(OW.data.useData(fakeData({deltas}), 'test'), true);
  setLineup({ally: ['d1'], me: 0, enemy: ['s1']});
  return {R: OW.recommend, OW, setLineup};
}

test('提升不足 2 个百分点不列出，最多展示前三名', () => {
  assert.equal(fixture(-4, [-2.1]).R.recList().rows.length, 0);
  const {R} = fixture(-1.5, [0.5, 0.4, 6]);
  assert.deepEqual(plain(R.recList().rows.map(r => r.h.id)), ['d4', 'd2']);
  assert.ok(!R.deskSummary().lines.some(l => l.includes('假d2')), '悬浮窗摘要行不重复列出推荐名单');
});

test('超过 +0.5 为好打、低于 -0.5 为难打，均势不归类，镜像跳过，全缺数据不参与换人', () => {
  const {R, OW, setLineup} = fixture(-3, [4]);
  const data = fakeData({deltas: [['d1', 's1', -3], ['d1', 's2', 3], ['d1', 's3', -8], ['d2', 's1', 9]]});
  assert.equal(OW.data.useData(data, 'test'), true);
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2', 's3', 'd1']});
  const {current} = R.recList();
  // 镜像 d1 不算样本，(-3 + 3 - 8) / 3 = -8/3
  assert.ok(Math.abs(current.score - (-8 / 3)) < 1e-8);
  assert.deepEqual(plain(current.bad.map(p => p.id)), ['s3', 's1']);
  assert.deepEqual(plain(current.good.map(p => p.id)), ['s2']);
  // ±0.5 以内算均势，既不算好打也不算难打；scoreText 不再输出 >+0.0 / <-0.0
  assert.equal(OW.data.useData(fakeData({deltas: [['d1', 's1', 0], ['d1', 's2', 0.4], ['d1', 's3', -0.5]]}), 'test'), true);
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2', 's3']});
  const even = R.recList().current;
  assert.equal(even.good.length, 0);
  assert.equal(even.bad.length, 0);
  assert.equal(R.scoreText(0.006), '0.0');
  assert.equal(R.scoreText(-0.006), '0.0');
  assert.equal(R.scoreText(0), '0.0');
  assert.equal(R.rateText(0), '50.0%');
  assert.equal(R.rateText(0.01), '>50.0%');
  assert.equal(R.rateText(-0.01), '<50.0%');
  assert.equal(R.rateText(null), '数据不足');
});

test('个人池、队友占用与 6v6 数据不足', () => {
  const {R, OW, setLineup} = fixture(-5, [8, 6, 4], {poolOnly: true, pool: ['d3', 'd4']});
  setLineup({ally: ['d1', 'd3'], me: 0, enemy: ['s1']});
  assert.deepEqual(plain(R.recList().rows.map(r => r.h.id)), ['d4']);
  OW.cfg.slots = 6;
  const six = R.recList();
  assert.equal(six.current.score, null);
  assert.equal(six.rows.length, 0);
  assert.match(six.verdict, /数据不足/);
  assert.match(R.deskSummary().source, /6v6 · 数据不足/);
});

for(const [label, rankLo, tierIdx] of [['全段位', null, 0], ['钻石', 5, 6]]) {
  test('5v5 真实韩服数据轮换阵容（' + label + '），对照原始权重验证推荐', () => {
    const {OW, setLineup, win} = load({data: true, cfg: {slots: 5, rankLo, rankHi: rankLo}});
    assert.equal(OW.data.initData(), true);
    const {heroes} = win.OWPICK_DATA;
    const delta = (a, b) => {
      if(a === b) return null;
      const wr = OW.data.wrEdge(a, b);
      const d = OW.data.duelEdge(a, b);
      return (d == null ? wr : OW.data.WR_WEIGHT * wr + OW.data.DUEL_WEIGHT * d) + OW.data.TEAM_WEIGHT * OW.data.teamEdge(a,b) + OW.data.mechAdjust(a, b);
    };
    for(let i = 0; i < heroes.length; i++){
      const enemies = Array.from({length: 5}, (_, j) => heroes[(i + j + 1) % heroes.length].id);
      setLineup({ally: [heroes[i].id], me: 0, enemy: enemies, n: 5});
      const avg = id => {
        const vals = enemies.filter(e => e !== id).map(e => delta(id, e));
        return vals.reduce((s, v) => s + v, 0) / vals.length;
      };
      const curAvg = avg(heroes[i].id);
      const ranked = heroes.filter(h => h.role === heroes[i].role && h.id !== heroes[i].id)
        .map(h => ({h, score: avg(h.id)})).sort((a, b) => b.score - a.score);
      const expected = ranked.filter(x => x.score - curAvg >= 2 - 1e-9).slice(0, 3);
      const r = OW.recommend.recList();
      const level = !expected.length ? 'stay' : curAvg <= 1e-9 && expected[0].score - curAvg >= 4 - 1e-9 ? 'go' : 'consider';
      assert.equal(r.level, level, heroes[i].id);
      assert.deepEqual(plain(r.rows.slice(0, 2).map(x => x.h.id)), plain(expected.slice(0, 2).map(x => x.h.id)));
      const covered = new Set(r.rows.slice(0, 2).flatMap(x => x.good.map(p => p.id)));
      let bestTarget = null;
      if(expected.length >= 2){
        for(const cand of ranked.slice(2)){
          if(cand.score < curAvg - 1e-9) continue;
          const goods = enemies.filter(e => e !== cand.h.id).map(e => ({id: e, value: delta(cand.h.id, e)}))
            .filter(p => p.value > 0).sort((a, b) => b.value - a.value);
          for(const p of goods){
            if(covered.has(p.id) || p.value < 6 - 1e-9) continue;
            if(!bestTarget || p.value > bestTarget.p.value + 1e-9) bestTarget = {h: cand.h, p};
          }
        }
      }
      assert.equal(r.rows[2]?.target?.id, bestTarget?.p.id);
      assert.equal(r.rows[2]?.h.id, bestTarget?.h.id ?? expected[2]?.h.id);
    }
  });
}

test('6v6 六名对手均按当期实测计分，缺实测标记时不退回 5v5 或旧矩阵', () => {
  const {OW, setLineup} = load({data: true, cfg: {slots: 6}});
  assert.equal(OW.data.initData(), true);
  setLineup({ally: ['reaper'], me: 0, enemy: ['widowmaker', 'pharah', 'mercy', 'ana', 'winston', 'dva'], n: 6});
  const D=OW.data, R=OW.recommend;
  const r=R.recList();
  assert.equal(r.current.matchups.length,6);
  for(const p of r.current.matchups){
    assert.equal(p.wr,null);
    assert.equal(p.value,.75*p.duel+.50*p.team+p.mechAdj);
  }
  const raw=D.DATA, {matrix6,...withoutMatrix}=raw;
  assert.ok(D.useData(withoutMatrix,'no matrix'));
  assert.equal(R.recList().current.score,r.current.score);
  assert.ok(D.useData({...raw,counterMetaSource:{'5v5':'observed'}},'no 6v6'));
  for(const fn of [D.M,D.duelEdge,D.teamEdge,D.duelStats,D.teamStats,D.relativeDuel]){
    assert.equal(fn('reaper','pharah'),null);
  }
  assert.match(R.recList().verdict,/数据不足/);
  assert.match(R.counterList('pharah').message,/数据不足/);
  assert.match(R.deskSummary().source,/数据不足/);
});

for(const [score, best, level] of [
  [-4, -2.1, 'stay'], [-1, 1, 'consider'], [-1, 2.9, 'consider'],
  [0, 4, 'go'], [-1.4, 4, 'go'], [0.1, 4.1, 'consider'], [1, 7, 'consider']
]) test('当前 ' + score + '，最佳 ' + best + ' → ' + level, () => {
  const {R} = fixture(score, [best]);
  assert.equal(R.recList().level, level);
  assert.equal(R.deskSummary().level, level);
  assert.equal(R.deskSummary().verdict, R.recList().verdict);
});

test('真实数据合并多个好打目标并同步悬浮窗和历史记录', () => {
  const {OW, setLineup} = load({data: true, cfg: {slots: 5, rankLo: 3, rankHi: 3}});
  assert.equal(OW.data.initData(), true);
  const state = setLineup({ally: ['reaper'], me: 0, enemy: ['widowmaker', 'winston', 'ana', 'mercy', 'pharah']});
  state.ally[0].manual = true;
  const r = OW.recommend.recList();
  const s = OW.recommend.deskSummary();
  assert.match(s.source, /白金/);
  assert.doesNotMatch(s.source, /韩服竞技/);
  assert.equal(s.hero, '死神 ' + OW.recommend.scoreText(r.current.score));
  assert.ok(s.lines.some(l => l.includes('黑百合')));
  OW.history.histNewShot(true);
  OW.history.noteMe();
  const saved = OW.history.hist.games[0].shots[0][2];
  assert.match(saved.source, /白金/);
  assert.equal(saved.results[0][0], 'reaper');
  assert.equal(saved.results[0][1], OW.recommend.scoreText(r.current.score));
});

test('继续使用时不推荐低收益替代英雄', () => {
  const {OW, setLineup} = load({data: true, cfg: {slots: 5, poolOnly: true, pool: ['cassidy', 'ana', 'bastion']}});
  OW.data.initData();
  setLineup({ally: ['ashe', 'bastion'], me: 0, enemy: ['pharah']});
  const r = OW.recommend.recList();
  if(r.level === 'stay'){
    assert.equal(r.rows.length, 0);
    assert.equal(OW.recommend.deskSummary().picks.length, 0);
  }
  setLineup({ally: ['ashe'], me: 0, enemy: []});
  assert.equal(OW.recommend.recList().rows.length, 0);
});

test('单敌克星查询只列超过 +0.5 分、按综合分降序最多 5 名，遵守职责/占用/池限制', () => {
  const {OW, R, setLineup} = fixture(0, [3, 7, 5]);
  const ids = () => plain(R.countersFor('s1').map(x => x.h.id));
  assert.deepEqual(ids(), ['d3', 'd4', 'd2']);
  OW.cfg.poolOnly = true;
  OW.cfg.pool = ['d2', 'd4', 't1'];
  setLineup({ally: ['d1', 'd2'], me: 0, enemy: ['s1']});
  assert.deepEqual(ids(), ['d4']);
  // 没有超过 50% 的候选时返回提示
  assert.equal(OW.data.useData(fakeData({deltas: [['d4', 's1', 0]]}), 'test'), true);
  assert.deepEqual(ids(), []);
  assert.match(R.counterList('s1').message, /综合占优/);
});

test('强针对可与当前同分，低 0.1 分就回退，留换不变', () => {
  const {OW, R, setLineup} = fixture(0, [5, 4, 6]);
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2']});
  let other = -6;
  // d2(均 2.5)、d3(均 2.1) 都打不过 s1（value < 0），所以 s1 未被前两名好打覆盖；d4 对 s1 为 +6（56%）
  OW.data.M = (a, b) => b === 's1'
    ? ({d1: 0, d2: -1, d3: -2, d4: 6})[a]
    : ({d1: 0, d2: 6, d3: 6.2, d4: other})[a];
  assert.equal(R.recList().rows[2].h.id, 'd4');
  assert.equal(R.recList().rows[2].target.id, 's1');
  assert.equal(R.deskSummary().picks[2].note, '仅针对 假s1');
  assert.equal(R.recList().level, 'consider');
  other = -6.2;
  assert.equal(R.recList().rows.length, 2);
  assert.equal(R.recList().level, 'consider');
});

for(const gap of ['d1', 'd2']) test(gap + ' 缺部分敌人数据时用有数据的敌人算平均，注明缺项且最多考虑换人', () => {
  const {OW, R, setLineup} = fixture(-4, [4]);
  OW.data.M = (a, b) => b === 's2' && a === gap ? null : ({d1: -4, d2: 4})[a];
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2']});
  const {current, rows, level} = R.recList(), summary = R.deskSummary();
  assert.equal(current.score, -4);
  assert.equal(rows[0].score, 4);
  assert.equal(level, 'consider');
  assert.equal(summary.level, 'consider');
  assert.equal(gap === 'd1' ? summary.warning : summary.picks[0].missing, '数据不足 · 假s2');
  assert.match(summary.picks[0].note, /较好应对 假s1/);
  // 只剩这 1 个缺数据的敌人时，整体为 null（数据不足）
  assert.equal(R.evaluate(OW.data.H[gap], ['s2']).score, null);
});

test('缺失的对位不能宣称较好应对，所有敌人都缺数据时不推荐', () => {
  const {OW, R, setLineup} = fixture(-4, [4], {poolOnly: true, pool: ['d2']});
  OW.data.M = (a, b) => a === 'd1' ? -4 : a === 'd2' && b === 's2' ? 4 : null;
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2']});
  const pick = R.deskSummary().picks[0];
  assert.doesNotMatch(pick.note, /假s1/);
  assert.match(pick.note, /较好应对 假s2/);
  assert.equal(pick.missing, '数据不足 · 假s1');
  OW.data.M = () => null;
  setLineup({ally: ['d1'], me: 0, enemy: ['s1', 's2']});
  assert.equal(R.recList().rows.length, 0);
  assert.match(R.deskSummary().warning, /数据不足 · 假s1、假s2/);
});

test('典型实战防误判：三放狗禅雅塔与路霸死神温斯顿均判定劣势建议换人', () => {
  const {OW, setLineup} = load({data: true, cfg: {slots: 5, rankLo: 5, rankHi: 5}});
  assert.equal(OW.data.initData(), true);
  // 禅雅塔面对末日铁拳+猎空+源氏三放狗不应再被判优势留用
  setLineup({ally: ['orisa', 'cassidy', 'mei', 'zenyatta', 'ana'], me: 3, enemy: ['doomfist', 'tracer', 'genji', 'kiriko', 'lucio']});
  const zenRec = OW.recommend.recList();
  assert.ok(zenRec.current.score < 0, '禅雅塔面对三放狗应为负分');
  assert.equal(zenRec.level, 'go');
  // 温斯顿面对白金路霸+死神应判定劣势建议换人
  OW.data.setRank(3, 3);
  setLineup({ally: ['winston', 'tracer', 'genji', 'ana', 'lucio'], me: 0, enemy: ['roadhog', 'reaper', 'cassidy', 'kiriko', 'mercy']});
  const winRec = OW.recommend.recList();
  assert.ok(winRec.current.score < 0, '温斯顿面对路霸+死神应为负分');
  assert.equal(winRec.level, 'go');
});

test('6v6 跨职责与两重装上限同时适用于推荐和克星，排除自己后计数',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:6}});
  OW.data.initData();
  const R=OW.recommend, enemy=['pharah'];
  const s=setLineup({ally:['ana','dva','winston','ashe'],me:0,enemy});
  assert.equal(R.recList().role,'support');
  assert.match(R.recList().hint,/仅 1 名支援/);
  for(const role of ['damage','all','tank','support']){
    s.roleOverride=role;
    assert.equal(R.recList().role,role);
    if(role!=='support') assert.match(R.recList().hint,/跨职责/);
    for(const row of [...R.recList().rows,...R.countersFor('pharah')]){
      assert.notEqual(row.h.role,'tank');
      if(role!=='all') assert.equal(row.h.role,role);
    }
  }
  s.roleOverride='tank';
  for(const me of [0,-1]){
    s.me=me;
    assert.match(R.recList().verdict,/我方已有 2 名重装/);
    assert.match(R.counterList('pharah').message,/我方已有 2 名重装/);
  }
  s.me=1;
  assert.ok(R.countersFor('pharah').length);
  s.roleOverride='all';
  OW.cfg.poolOnly=true; OW.cfg.pool=['ashe','dva','cassidy'];
  assert.deepEqual(plain(R.countersFor('pharah').map(x=>x.h.id)),['cassidy']);
  OW.cfg.slots=5;
  assert.equal(R.recList().role,'tank');
});

test('单坦伙伴提示只在排序后添加，分数、推荐顺序和克星顺序均不变',()=>{
  const {OW,setLineup}=load({data:true,cfg:{slots:6,role:'tank'}});
  const R=OW.recommend,D=OW.data; D.initData();
  setLineup({ally:['dva'],enemy:['widowmaker','mercy','winston','dva','ana','pharah']});
  const snapshot=()=>plain([R.recList().rows.map(r=>[r.h.id,r.score]),R.countersFor('pharah').map(r=>[r.h.id,r.p.value])]);
  const before=snapshot();
  assert.ok(R.recList().rows.some(r=>r.duo?.good));
  for(const [v,text] of [[1.5,'与 D.Va 很搭'],[0,undefined],[-.5,'与 D.Va 节奏偏冲突']]){
    D.duo=(_,partner)=>{assert.equal(partner,'dva');return v;};
    assert.deepEqual(snapshot(),before);
    for(const r of [...R.recList().rows,...R.countersFor('pharah')]) assert.equal(r.duo?.text,text);
  }
});
