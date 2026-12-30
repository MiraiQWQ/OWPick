/* 推荐算法检查：用自己编的一小份假数据（通过 OW.data.useData 换进去），不依赖每天在变的真实数据。
   每个测试都 setup() 一个全新的上下文，配置、英雄池、阵容互不影响。
   假英雄：坦克 t1 t2 t3，输出 d1 d2 d3 d4，支援 s1 s2 s3。克制表默认全是 null（没数据），每个测试只填自己要用的几格。 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, plain} = require('./load.js');

const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} 实际 ${a}，应该是 ${b}`);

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
// 默认把搭配 / 强度 / 风格 / 熟练度 / 地图都关掉，只剩克制分，算起来清楚；要测哪项再单独打开
const BASE_CFG = {slots: 5, roleWeighting:false, role: 'all', excl: true, fill: true, synOn: false, tierOn: false, styleOn: false, famOn: false, mapOn: false, pool: [], poolNo: [], poolOnly: false};
/** 新上下文 + 换上假数据。globals 用来塞 OWPICK_COMPS / OWPICK_DUOS（core/data.js 加载时就读走了，只能提前塞） */
function setup({data = {}, cfg = {}, globals} = {}){
  const env = load({cfg: {...BASE_CFG, ...cfg}, globals});
  assert.equal(env.OW.data.useData(fakeData(data), '测试'), true);
  // 假英雄没有网站资料。为职业、排序与换人测试显式提供明确目标，真实证据检查见 review.test.js。
  const pair=env.OW.review.pair;
  env.OW.review.pair=(a,b)=>{
    const p=pair(a,b);
    return {...p,clear:p.score>=1};
  };
  return {...env, R: env.OW.recommend, D: env.OW.data, cfg: env.OW.cfg};
}
const ids = rows => rows.map(r => r.h.id);

/* ---------- allyNeeds：我方还缺什么职业 ---------- */
test('allyNeeds 5v5：按 1 坦 2 输出 2 支援算还缺几个', () => {
  const {R, setLineup} = setup();
  setLineup({ally: ['t1', 'd1']});
  eq(R.allyNeeds(), {tank: 0, damage: 1, support: 2});
  setLineup({ally: ['d1', 'd2', 'd3']});
  eq(R.allyNeeds(), {tank: 1, damage: -1, support: 2}, '多出来的职业是负数');
  setLineup({ally: ['xx', 'd1']});
  eq(R.allyNeeds(), {tank: 1, damage: 1, support: 2}, '不认识的英雄 id 当空格');
});

test('allyNeeds：一个都没认出、或者全满时返回 null', () => {
  const {R, setLineup} = setup();
  setLineup({ally: []});
  assert.equal(R.allyNeeds(), null);
  setLineup({ally: ['t1', 'd1', 'd2', 's1', 's2']});
  assert.equal(R.allyNeeds(), null);
});

test('allyNeeds：标了自己时不算自己那格（剩下的就是你该补的）', () => {
  const {R, setLineup} = setup();
  setLineup({ally: ['t1', 'd1', 'd2', 's1', 's2'], me: 0});
  eq(R.allyNeeds(), {tank: 1, damage: 0, support: 0});
  setLineup({ally: ['t1'], me: 0});
  assert.equal(R.allyNeeds(), null, '除了自己一个都没有');
});

test('allyNeeds 6v6：按 2 坦 2 输出 2 支援算（看格子数，6 格就是 6v6）', () => {
  const {R, setLineup} = setup({cfg: {slots: 6}});
  setLineup({ally: ['t1', 't2', 's1'], n: 6});
  eq(R.allyNeeds(), {tank: 0, damage: 2, support: 1});
  setLineup({ally: ['t1', 'd1'], n: 6});
  eq(R.allyNeeds(), {tank: 1, damage: 1, support: 2});
});

/* ---------- pickRoles（没导出，通过 swapPlan / deskSummary 的结果看）：该在哪些职业里挑 ---------- */
// 每个英雄都对 d4 有点克制数据，推荐列表不会空
const ALL_VS_D4 = HEROES.filter(h => h.id !== 'd4').map((h, i) => [h.id, 'd4', 1 + i * 0.1]);

test('pickRoles 6v6：队友已有两个坦克、自己标的也是坦克 → 改到缺人的职业里挑', () => {
  const {R, setLineup} = setup({cfg: {slots: 6}, data: {counter: ALL_VS_D4}});
  setLineup({ally: ['t3', 't1', 't2', 'd1'], enemy: ['d4'], me: 0, n: 6});
  const sw = R.swapPlan(R.recCtx());
  assert.equal(sw.over, true);
  eq(sw.roles, ['damage', 'support']);
  assert.equal(sw.kind, 'go', '职业已满时有别的可选就直接建议换');
  assert.ok(sw.alts.length > 0 && sw.alts.every(r => r.h.role !== 'tank'), '备选里不该有坦克');
  const s = R.deskSummary(3);
  assert.equal(s.roleCn, '输出 / 支援');
  assert.equal(s.swap.kind, 'go');
  assert.ok(s.picks.every(p => p.role !== 'tank'));
});

test('pickRoles 5v5：固定职责，队友看起来占满了自己的职业也不改推别的职业', () => {
  const {R, setLineup} = setup({data: {counter: ALL_VS_D4}});
  // 我是 d3，队友认出两个输出（比如认错了一个）：5v5 也只在输出里比
  setLineup({ally: ['d3', 't1', 'd1', 'd2', 's1'], enemy: ['d4'], me: 0});
  const sw = R.swapPlan(R.recCtx());
  assert.equal(sw.over, false);
  eq(sw.roles, ['damage']);
  assert.ok(sw.alts.every(r => r.h.role === 'damage'), '备选只能是输出');
  assert.notEqual(sw.kind === 'go' && /已满/.test(sw.sub), true);
  const s = R.deskSummary(3);
  assert.equal(s.roleCn, '输出');
  assert.ok(s.picks.every(p => p.role === 'damage'));
  assert.ok(!s.swap || !/够多/.test(s.swap.text), '不该提示“队友已经有够多输出了”');
  const res = R.recList();
  assert.ok(res.rows.length > 0 && res.rows.every(r => r.h.role === 'damage'), '推荐列表里也只能出现输出');
  assert.ok(res.cands.every(h => h.role === 'damage'), '逐个应对的个人候选也限定为输出');
});

test('5v5 个人推荐：无同职责克制时不退到其他职责；取消标记可以查看理论应对', () => {
  const {R, cfg, setLineup} = setup({data:{counter:[['d1','d4',.5],['s1','d4',9]]}});
  cfg.role = 'support'; // 个人推荐优先遵守锁职责，不会按理论职业筛选绕过锁定
  setLineup({ally:['d1'], enemy:['d4'], me:0});
  eq(ids(R.recList().rows), []);
  eq(R.swapPlan(R.recCtx()).alts, []);
  eq(R.deskSummary(20).picks, []);
  assert.match(R.recSubText(R.recList()), /个人推荐：输出/);
  setLineup({ally:['d1'], enemy:['d4']});
  eq(ids(R.recList().rows), ['s1']);
});

test('个人推荐：三处遵守同一个严格英雄池开关，关闭时即使已有两个熟练英雄也可推荐池外', () => {
  const {R, cfg, setLineup} = setup({data:{counter:[['d1','t1',1],['d2','t1',2],['d3','t1',8],['d4','t1',9],['s1','t1',12]]}});
  cfg.pool = ['d1','d2'];
  cfg.role = 'support';
  cfg.excl = false; // 实际换人时，仍不能推荐队友已在用的英雄
  setLineup({ally:['d1','d4'], enemy:['t1'], me:0});
  const check = (usePool, expected) => {
    cfg.poolOnly = usePool;
    const rec = R.recList(), overlay = R.deskSummary(20), sw = R.swapPlan(rec.ctx);
    eq(ids(rec.rows), expected);
    eq(overlay.picks.map(p => p.cn), expected.map(id => '假'+id));
    eq(ids(sw.alts), expected.filter(id => id !== 'd1'));
    assert.equal(overlay.usePool, usePool);
  };
  check(false, ['d3','d2','d1']);
  check(true, ['d2','d1']);
  cfg.poolNo = ['d1','d2'];
  check(true, []);
  assert.match(R.deskSummary().swap.text, /英雄池为空/);
  assert.equal(R.swapPlan(R.recCtx()).kind,'none');
});

test('6v6 个人推荐：补位开关在主界面、换人和悬浮窗一致', () => {
  const {R,cfg,setLineup} = setup({cfg:{slots:6}, data:{counter:ALL_VS_D4}});
  setLineup({ally:['t3','t1','t2','d1'], enemy:['d4'], me:0,n:6});
  for(const fill of [true,false]){
    cfg.fill=fill;
    const rec=R.recList(), sw=R.swapPlan(rec.ctx), overlay=R.deskSummary(20);
    assert.ok(rec.rows.length>0);
    eq(overlay.picks.map(p=>p.cn), rec.rows.map(r=>r.h.cn));
    eq(ids(sw.alts), ids(rec.rows).filter(id=>id!=='t3').slice(0,3));
    assert.equal(sw.over,fill);
    assert.ok(rec.rows.every(r=>fill ? r.h.role!=='tank' : r.h.role==='tank'));
  }
});

test('pickRoles：自己的职业还缺人 → 只在本职业里挑', () => {
  const {R, setLineup} = setup({data: {counter: ALL_VS_D4}});
  setLineup({ally: ['t1', 'd1', 'd2', 's1'], enemy: ['d4'], me: 0});
  const sw = R.swapPlan(R.recCtx());
  assert.equal(sw.over, false);
  eq(sw.roles, ['tank']);
  assert.ok(sw.alts.every(r => r.h.role === 'tank'));
});

test('pickRoles：没标自己 → 只在还缺人的职业里挑；不缺人时看“职业”筛选', () => {
  const {R, cfg, setLineup} = setup({data: {counter: ALL_VS_D4}});
  setLineup({ally: ['t1', 'd1', 'd2'], enemy: ['d4']});
  assert.equal(R.deskSummary().roleCn, '支援');
  assert.ok(R.deskSummary().picks.every(p => p.role === 'support'));
  setLineup({ally: [], enemy: ['d4']});
  assert.equal(R.deskSummary().roleCn, '全部');
  cfg.role = 'damage';
  assert.equal(R.deskSummary().roleCn, '输出');
});

/* ---------- recList：推荐列表 ---------- */
test('recList：排除队友已经选了的英雄（cfg.excl），关掉就不排除', () => {
  const {R, cfg, setLineup} = setup({cfg: {fill: false}, data: {counter: ALL_VS_D4}});
  setLineup({ally: ['d1', 's1'], enemy: ['d4']});
  let got = ids(R.recList().rows);
  assert.ok(!got.includes('d1') && !got.includes('s1'), '队友的英雄不该出现：' + got);
  assert.ok(got.includes('d2'));
  cfg.excl = false;
  got = ids(R.recList().rows);
  assert.ok(got.includes('d1') && got.includes('s1'));
});

test('recList：标了自己时，自己现在玩的英雄不排除（方便对照）', () => {
  const {R, setLineup} = setup({cfg: {fill: false}, data: {counter: ALL_VS_D4}});
  setLineup({ally: ['d1', 's1'], enemy: ['d4'], me: 0});
  const got = ids(R.recList().rows);
  assert.ok(got.includes('d1'), '自己的英雄应该在列表里');
  assert.ok(!got.includes('s1'), '队友的英雄应该被排除');
});

test('recList：只看英雄池（poolOnly 且池里有英雄）', () => {
  const {R, cfg, setLineup} = setup({cfg: {fill: false}, data: {counter: ALL_VS_D4}});
  setLineup({ally: [], enemy: ['d4']});
  cfg.poolOnly = true;
  assert.equal(R.recList().rows.length, 0, '空池不扩大范围');
  cfg.pool = ['d2', 's2', 't3'];
  eq(R.recList().cands.map(h => h.id).sort(), ['d2', 's2', 't3']);
  eq(ids(R.recList().rows).sort(), ['d2', 's2', 't3']);
  cfg.poolNo = ['t3'];
  eq(ids(R.recList().rows).sort(), ['d2', 's2'], '排除掉的不算在池里');
  cfg.poolOnly = false;
  assert.equal(R.recList().rows.length, N - 1);
});

test('recList：按“职业”筛选，没有克制数据的英雄不进列表，没有敌人时列表为空', () => {
  const {R, cfg, setLineup} = setup({cfg: {fill: false}, data: {counter: [['s1', 'd4', 1], ['s2', 'd4', 2], ['d1', 'd4', 3]]}});
  setLineup({ally: [], enemy: ['d4']});
  eq(ids(R.recList().rows), ['d1', 's2', 's1'], '只有对 d4 有数据的三个，按分数从高到低');
  cfg.role = 'support';
  eq(ids(R.recList().rows), ['s2', 's1']);
  setLineup({ally: [], enemy: []});
  eq(R.recList().rows, []);
});

test('recList：缺的职业排前面（cfg.fill），同一档按分数；关掉就纯按分数', () => {
  const {R, cfg, setLineup} = setup({data: {counter: [['d3', 'd4', 9], ['t2', 'd4', 5], ['s2', 'd4', 1], ['s3', 'd4', 2]]}});
  setLineup({ally: ['t1', 'd1', 'd2'], enemy: ['d4']});   // 还缺 2 个支援
  const res = R.recList();
  eq(ids(res.rows), ['s3', 's2', 'd3', 't2']);
  eq(res.lack, ['支援 2']);
  cfg.fill = false;
  eq(ids(R.recList().rows), ['d3', 't2', 's3', 's2']);
});

/* ---------- 对面坦克加权 ---------- */
test('tankW：5v5 对面坦克 ×1.5，6v6 ×1.2，打别的职业 ×1', () => {
  const {R, cfg} = setup();
  assert.equal(R.tankW(), 1.5);
  assert.equal(R.roleW('t1'), 1.5);
  assert.equal(R.roleW('d1'), 1);
  assert.equal(R.roleW('s1'), 1);
  cfg.slots = 6;
  assert.equal(R.tankW(), 1.2);
  assert.equal(R.roleW('t1'), 1.2);
});

test('evalHero 克制分：对面坦克那一项按 tankW 加权', () => {
  const {R, cfg, setLineup} = setup({data: {counter: [['d1', 't1', 2], ['d1', 'd4', -1]]}});
  setLineup({ally: [], enemy: ['t1', 'd4']});
  let r = R.evalHero('d1', R.recCtx());
  near(r.counter, 2 * 1.5 - 1, '5v5');
  assert.equal(r.known, 2);
  eq(r.parts, [['t1', 2], ['d4', -1]], 'parts 里记的是没加权的原始分');
  cfg.slots = 6;
  setLineup({ally: [], enemy: ['t1', 'd4'], n: 6});
  r = R.evalHero('d1', R.recCtx());
  near(r.counter, 2 * 1.2 - 1, '6v6（没有 6v6 表时用 5v5 的分）');
});

test('6v6 优先用 6v6 克制表，某一对没数据时退回 5v5', () => {
  const {R, D, setLineup} = setup({cfg: {slots: 6}, data: {counter: [['d1', 'd4', 1], ['d2', 'd4', 1]], counter6: [['d1', 'd4', 4]]}});
  assert.equal(D.M('d1', 'd4'), 4);
  assert.equal(D.M('d2', 'd4'), 1, '6v6 表里没这一对，用 5v5 的');
  assert.equal(D.M('d4', 'd1'), -4);
  setLineup({ally: [], enemy: ['d4'], n: 6});
  assert.equal(R.evalHero('d1', R.recCtx()).counter, 4);
});

/* ---------- evalHero：推荐分 = 各项之和 ---------- */
const scoreOf = (r, R, D) => r.counter + r.mb * D.MAP_W + r.sy * R.SYN_W + r.tb * R.TIER_W + r.se * R.STYLE_W + r.fb + r.db * R.DUO_W;

/* ---------- 分段位的版本强度（暴雪官网，只影响强度，不影响克制） ---------- */
// d1 在 8 个段位里：青铜 [55, 出场率 1%]，其余段位 [50, 10]；d2 每个段位都是 [56, 9]
const RANK8 = (first, rest) => [first, ...Array(7).fill(rest)];
const RANK_DATA = {stats: {'5v5': {d1: {wr: 51, pr: 5, t: 'B', n: 1000}}},
  rankStats: {src: '测试', ranks: ['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster'],
    h: {d1: RANK8([55, 1], [50, 10]), d2: RANK8([56, 9], [56, 9])}}};

test('段位：默认全部 → 用 Counterwatch 全段位；选了段位 → 用这个段位的，出场率低的向 50% 收缩', () => {
  const {D} = setup({cfg: {tierOn: true}, data: RANK_DATA});
  assert.equal(D.rankActive(), false);
  near(D.heroStat('d1').wr, 51, '默认是 Counterwatch 的');
  D.setRank(0);   // 只看青铜
  assert.equal(D.rankText(), '青铜');
  near(D.heroStat('d1').wr, 52.5, '55 按出场率 1% 收一半：50 + 5 × 1/2');
  near(D.heroStat('d2').wr, 55.4, '56 出场率 9%：50 + 6 × 0.9');
  assert.equal(D.heroStat('d2').t, 'S');
  D.setRank(0, 1);   // 青铜 ~ 白银：两个段位平均
  assert.equal(D.rankText(), '青铜 ~ 白银');
  near(D.heroStat('d1').wr, 51.3, '(52.5 + 50) / 2，保留一位');
  D.setRank(null);
  near(D.heroStat('d1').wr, 51, '选回全部');
});

test('段位：青铜维持统计权重，钻石和宗师降权；6v6 没有分段位数据', () => {
  const {R, D, cfg, setLineup} = setup({cfg: {tierOn: true}, data: {...RANK_DATA, counter: [['d1', 'd4', 2]]}});
  setLineup({ally: [], enemy: ['d4']});
  const all = R.evalHero('d1', R.recCtx());
  D.setRank(0);
  const bronze = R.evalHero('d1', R.recCtx());
  near(bronze.counter, all.counter, '青铜统计权重100%');
  near(bronze.rankBoost, .25);
  near(bronze.contextScore, .25, '版本强度只加一次，不重复计入辅助原值');
  D.setRank(5);
  near(R.evalHero('d1', R.recCtx()).counter, all.counter*.75);
  D.setRank(7);
  near(R.evalHero('d1', R.recCtx()).counter, all.counter*.5);
  near(D.rankCounterWeight(), .5);
  near(bronze.tb, 2.5, '强度分换成青铜的 52.5 − 50');
  near(all.tb, 1);
  cfg.slots = 6;
  assert.equal(D.rankActive(), false, '6v6 不用分段位数据');
  near(D.heroStat('d1').wr, 51);
});

test('evalHero 5v5：克制 + 地图 + 搭配 + 强度 + 风格 + 熟练度，辅助项不能压过克制分', () => {
  const {R, D, setLineup} = setup({
    cfg: {synOn: true, tierOn: true, styleOn: true, famOn: true, mapOn: true, map: 'm1', pool: ['d1']},
    // 风格：对面两个都是纯远程消耗，d1 是纯突进（突进克消耗）
    globals: {OWPICK_COMPS: {t1: [3, 0, 0], d4: [3, 0, 0], d1: [0, 0, 3]}},
    data: {
      counter: [['d1', 't1', 2], ['d1', 'd4', -1]],
      syn: [['d1', 's1', 2]],
      stats: {'5v5': {d1: {wr: 53, pr: 5, t: 'A', n: 1000}}},
      maps: [{id: 'm1', en: 'M1', cn: '图一', mode: 'control', arch: [50, 50, 50], b: {d1: 1.2}}],
    },
  });
  setLineup({ally: ['d1', 's1'], enemy: ['t1', 'd4'], me: 0});
  const ctx = R.recCtx();
  assert.ok(ctx.useMap && ctx.useSyn && ctx.useTier && ctx.useFam && ctx.eStyle, '各项开关都应该打开');
  const r = R.evalHero('d1', ctx);
  near(r.counter, 2);          // 2 × 1.5（坦克）− 1
  near(r.mb, 1.2);             // × MAP_W 2.5 = 3
  near(r.sy, 2);               // × SYN_W 1.5 = 3
  near(r.tb, 3);               // 53 − 50，× TIER_W 1 = 3
  near(r.se, 1);               // 纯突进打纯消耗 = 1，× STYLE_W 2 = 2
  near(r.fb, 2.4);             // 手动加进池、还没记录：4 × 0.6
  near(r.db, 0);               // 5v5 不算双坦
  near(r.contextRaw, scoreOf(r, R, D)-r.counter);
  near(r.score, 2 + .45*13.4/16.4, '克制为主，辅助总计不超过 0.45');
  assert.equal(r.sm, 0, '对面主风格是远程消耗');
});

test('evalHero：关掉开关的那一项不算分', () => {
  const {R, D, cfg, setLineup} = setup({
    cfg: {synOn: true, tierOn: true, famOn: true, mapOn: true, map: 'm1', pool: ['d1']},
    data: {counter: [['d1', 'd4', 1]], syn: [['d1', 's1', 2]], stats: {'5v5': {d1: {wr: 53}}},
      maps: [{id: 'm1', en: 'M1', cn: '图一', mode: 'control', b: {d1: 1.2}}]},
  });
  setLineup({ally: ['d1', 's1'], enemy: ['d4'], me: 0});
  Object.assign(cfg, {synOn: false, tierOn: false, famOn: false, mapOn: false});
  const r = R.evalHero('d1', R.recCtx());
  eq([r.sy, r.tb, r.fb, r.mb], [0, 0, 0, 0]);
  near(r.score, 1);
  near(r.score, scoreOf(r, R, D));
});

test('evalHero 6v6：双坦搭配（duos.js）计入，坦克之间不用搭档协同；两个坦克队友取平均', () => {
  const {R, D, setLineup} = setup({
    cfg: {slots: 6, synOn: true},
    globals: {OWPICK_DUOS: {type: {}, pairs: [['t1', 't2', 2], ['t3', 't2', -1]]}},
    data: {counter: [['t2', 'd4', 1]], syn: [['t2', 't1', 5], ['t2', 's1', 1]]},
  });
  setLineup({ally: ['t2', 't1', 's1'], enemy: ['d4'], me: 0, n: 6});
  let r = R.evalHero('t2', R.recCtx());
  near(r.sy, 1, '坦克 + 坦克的搭档协同在 6v6 不算，只剩 s1 的');
  near(r.db, 2);
  near(r.contextRaw, 1 * R.SYN_W + 2 * R.DUO_W);
  near(r.score, 1 + .45*r.contextRaw/(3+r.contextRaw));
  setLineup({ally: ['t2', 't1', 't3'], enemy: ['d4'], me: 0, n: 6});
  r = R.evalHero('t2', R.recCtx());
  near(r.db, (2 - 1) / 2, '两个坦克队友取平均');
});

/* ---------- swapPlan：换人建议 ---------- */
test('swapPlan：同职业最好的高出 SWAP_MIN（2）分才建议换', () => {
  assert.equal(setup().R.SWAP_MIN, 2);
  const plan = d2 => {
    const {R, OW, setLineup} = setup({data: {counter: [['d1', 'd4', 1], ['d2', 'd4', d2], ['s1', 'd4', 9]]}});
    // 这里单测充分证据下的原始两分门槛；低覆盖的门槛独立测试。
    const pair=OW.review.pair;OW.review.pair=(a,b)=>{const p=pair(a,b);return p.score==null?p:{...p,review:{state:p.score>=0?'good':'bad',tier:2,score:0,label:'合成证据'}};};
    setLineup({ally: ['d1'], enemy: ['d4'], me: 0});
    return R.swapPlan(R.recCtx());
  };
  let sw = plan(3);
  assert.equal(sw.kind, 'go', '正好高 2 分就建议换');
  assert.equal(sw.best.h.id, 'd2');
  near(sw.diff, 2);
  eq(sw.roles, ['damage'], '只和同职业比（支援 s1 分再高也不算）');
  assert.equal(plan(2.9).kind, 'close', '高不到 2 分：差不多');
  assert.equal(plan(1).kind, 'stay', '一样高：不用换');
  assert.equal(plan(0.5).kind, 'none', '微弱优势不进入换人备选');
});

test('swapPlan：自己没有克制数据 → nodata；没有可换的 → none；没标自己 / 没有敌人 → null', () => {
  let env = setup({data: {counter: [['d2', 'd4', 3]]}});
  env.setLineup({ally: ['d1'], enemy: ['d4'], me: 0});
  assert.equal(env.R.swapPlan(env.R.recCtx()).kind, 'nodata');
  env = setup({data: {counter: [['d1', 'd4', 3]]}});
  env.setLineup({ally: ['d1'], enemy: ['d4'], me: 0});
  assert.equal(env.R.swapPlan(env.R.recCtx()).kind, 'none');
  env.setLineup({ally: ['d1'], enemy: ['d4']});
  assert.equal(env.R.swapPlan(env.R.recCtx()), null);
  env.setLineup({ally: ['d1'], enemy: [], me: 0});
  assert.equal(env.R.swapPlan(env.R.recCtx()), null);
});

test('swapPlan：队友已经在玩的英雄不作为备选', () => {
  const {R, setLineup} = setup({data: {counter: [['d1', 'd4', 1], ['d2', 'd4', 5], ['d3', 'd4', 2]]}});
  setLineup({ally: ['d1', 'd2'], enemy: ['d4'], me: 0});
  const sw = R.swapPlan(R.recCtx());
  eq(ids(sw.alts), ['d3']);
  assert.equal(sw.kind, 'close');
});

/* ---------- threats：逐个应对 ---------- */
test('threats：按对我方的威胁从大到小排，重复的敌人只算一次，最大威胁 ≥ 3 才标重点', () => {
  const {R, D, setLineup} = setup({data: {counter: [
    ['d3', 't1', 2], ['d3', 'd1', 2.5],   // d3 威胁 4.5
    ['d4', 's1', 1], ['d4', 't1', -0.5],  // d4 威胁 0.5
    ['s2', 'd3', 3], ['t2', 'd3', 1], ['d2', 'd3', -1],
  ]}});
  setLineup({ally: ['t1', 'd1', 's1'], enemy: ['d4', 's3', 'd3', 'd4']});   // s3 对我方没有数据
  const {list, hasAllies} = R.threats(['d4', 's3', 'd3', 'd4'], D.HEROES);
  assert.equal(hasAllies, true);
  eq(list.map(x => x.e), ['d3', 'd4', 's3'], '没有数据的排最后');
  near(list[0].t, 4.5);
  eq(list[0].hits, [['d1', 2.5], ['t1', 2]], '只列 ≥ 2 分的，从大到小');
  eq(list.map(x => x.focus), [true, false, false]);
  assert.equal(list[2].n, 0);
  eq(list[0].best, [['s2', 3], ['t2', 1]], '最克它的：只要正分，从大到小');
});

test('threats：最大威胁不到 3 不标重点；我方一个都没认出时保持原顺序', () => {
  const {R, D, setLineup} = setup({data: {counter: [['d3', 't1', 2], ['d4', 't1', 1]]}});
  setLineup({ally: ['t1'], enemy: ['d4', 'd3']});
  let r = R.threats(['d4', 'd3'], D.HEROES);
  eq(r.list.map(x => x.e), ['d3', 'd4']);
  assert.equal(r.list[0].focus, false);
  setLineup({ally: [], enemy: ['d4', 'd3']});
  r = R.threats(['d4', 'd3'], D.HEROES);
  assert.equal(r.hasAllies, false);
  eq(r.list.map(x => x.e), ['d4', 'd3']);
});

/* ---------- matchup：这局形势 ---------- */
test('matchup：任一方没人时为 null；克制占优时胜率 > 50，并限制在 10~90', () => {
  const {R, setLineup} = setup({data: {counter: [['d1', 'd4', 3], ['s1', 'd4', 2]]}});
  setLineup({ally: ['d1'], enemy: []});
  assert.equal(R.matchup(), null);
  setLineup({ally: ['d1', 's1'], enemy: ['d4']});
  const m = R.matchup();
  assert.ok(m.win > 50 && m.win <= 90, '胜率 ' + m.win);
  const big = setup({data: {counter: [['d1', 'd4', 500]]}});
  big.setLineup({ally: ['d1', 'd2', 'd3', 's1', 's2'], enemy: ['d4', 't1', 't2', 's3', 't3']});
  assert.equal(big.R.matchup().win, 90);
  big.setLineup({ally: ['d4', 't1', 't2', 's3', 't3'], enemy: ['d1', 'd2', 'd3', 's1', 's2']});
  assert.equal(big.R.matchup().win, 10);
});

/* ---------- 开局推荐：刚开局时不看克制，按地图 / 队友搭配 / 队友打法推荐 ---------- */
test('openingInfo：对面没认出人且有队友 → noenemy；时间 ≤ 15 秒 → clock；关掉开关 → null', () => {
  const {R, setLineup, cfg} = setup();
  setLineup({ally: ['t1', 'd1'], enemy: [], me: 1});
  assert.equal(R.openingInfo().why, 'noenemy');
  setLineup({ally: ['d1'], enemy: [], me: 0});
  assert.equal(R.openingInfo(), null, '除了自己没有队友、也没选地图：不算开局，照旧提示先认敌人');
  let st = setLineup({ally: ['t1'], enemy: []});
  st.clock = 15;
  eq(R.openingInfo(), {why: 'clock', sec: 15});
  st.clock = 16;
  assert.equal(R.openingInfo(), null, '过 15 秒且没有识别到敌人，不再视为开局');
  assert.equal(R.recList().ctx.waitingForEnemy, true);
  assert.equal(R.deskSummary(3).picks.length, 0);
  assert.equal(R.deskSummary(3).waitingForEnemy, true);
  st = setLineup({ally:['t1'],enemy:['d4']});
  st.clock = 1;
  assert.equal(R.openingInfo(), null, '任何时候已认出敌人立即切换克制');
  st.clock = 0;
  cfg.openOn = false;
  assert.equal(R.openingInfo(), null, '开局推荐关掉了');
});

test('开局推荐：不算克制，按队友搭配挑；对面定了（时间过了）再按克制', () => {
  const {R, setLineup} = setup({data: {counter: [['d1', 'd4', 5]], syn: [['s2', 't1', 5]]}, cfg: {synOn: true}});
  let st = setLineup({ally: ['t1'], enemy: []});
  st.clock = 10;
  let res = R.recList();
  assert.ok(res.ctx.opening);
  eq(res.enemies, [], '开局时对面还会换，不拿来算克制');
  eq(res.ctx.seen, []);
  assert.equal(ids(res.rows)[0], 's2', '和队友 t1 搭的 s2 排第一');
  assert.ok(res.rows.every(r => r.counter === 0));
  st = setLineup({ally:['t1'],enemy:['d4']});
  st.clock = 20;
  res = R.recList();
  assert.equal(ids(res.rows)[0], 'd1', '过了开局：克 d4 的 d1 排第一');
});

test('时间 OCR 不明确时只允许明确问号开局，头像识别失败则提示待确认', () => {
  const {R,setLineup}=setup();
  const state=setLineup({ally:['t1'],enemy:[]});
  state.clock=null;
  for(const slot of state.enemy) Object.assign(slot,{thumbUrl:'test',unknown:true});
  assert.equal(R.openingInfo().why,'noenemy');
  state.enemy[0].unknown=false;
  assert.equal(R.openingInfo(),null);
  assert.equal(R.recList().ctx.waitingForEnemy,true);
  assert.equal(R.deskSummary(3).picks.length,0);
});

test('styleFit：打法一样 +1，完全不同 -0.5；开局时和队友打法合的加分', () => {
  const {R, setLineup} = setup({cfg: {styleOn: true}, globals: {OWPICK_COMPS: {t1: [3, 0, 0], d2: [3, 0, 0], d3: [0, 0, 3]}}});
  near(R.styleFit([1, 0, 0], [1, 0, 0]), 1);
  near(R.styleFit([1, 0, 0], [0, 1, 0]), -0.5);
  setLineup({ally: ['t1'], enemy: []});
  const rows = R.recList().rows, by = Object.fromEntries(rows.map(r => [r.h.id, r]));
  near(by.d2.af, 1);
  near(by.d2.score, R.FIT_W, '只开了风格：分数就是 合不合 × FIT_W');
  near(by.d3.af, -0.5);
  assert.ok(ids(rows).indexOf('d2') < ids(rows).indexOf('d3'));
});

test('deskSummary 开局：给出开局说明，不估胜率，理由里有搭的队友和合不合', () => {
  const {R, setLineup} = setup({data: {syn: [['s2', 't1', 5]]}, cfg: {synOn: true, styleOn: true}, globals: {OWPICK_COMPS: {t1: [3, 0, 0], s2: [3, 0, 0]}}});
  setLineup({ally: ['t1', 's1'], enemy: [], me: 1});
  const s = R.deskSummary(3);
  assert.equal(s.opening, '对面还没选人');
  assert.equal(s.win, null);
  assert.equal(s.picks[0].cn, '假s2');
  eq(s.picks[0].syn, ['假t1']);
  assert.equal(s.picks[0].fit, '消耗');
  assert.ok(s.swap, '标了自己：开局也给换不换的建议');
});

test('换人影响只比较当前英雄，抵消互换位置，数据不全不下结论', ()=>{
  const {R,setLineup} = setup({data:{counter:[['d1','s1',3],['d1','s2',-3]]}});
  const state = setLineup({ally:['d1'],me:0,enemy:['s2']});
  eq(R.swapImpact(),[]);
  const slot = state.enemy[0];
  slot.swapFrom = 's1';
  assert.match(R.deskSummary().impact[0],/假s1 → 假s2.*假d1对位更吃力/);
  Object.assign(slot,{hero:'s1',swapFrom:'s2'});
  assert.match(R.swapImpact()[0],/更有利/);
  Object.assign(state.enemy[1],{hero:'s2',swapFrom:'s1'});
  eq(R.swapImpact(),[]);
  state.enemy[1].swapFrom = '';
  slot.swapFrom = 's3';
  assert.match(R.swapImpact()[0],/数据不足/);
  slot.kept = true;
  eq(R.swapImpact(),[]);
  slot.kept = false;
  state.me = -1;
  eq(R.swapImpact(),[]);
});
