/* 数据检查：用仓库里真实的 data.js / data.json / comps.js / duos.js / perks.js / guides.js。
   data.js 每天由 update_data.py 自动更新（update-data.yml 里更新完会先跑这些测试，不过就不提交），
   所以这里只查“形状对不对、数值离不离谱、手写的经验表里有没有打错英雄 id”，不查具体分数。 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {ROOT, loadDataFiles, load, plain} = require('./load.js');
// 数组是在 vm 上下文里造出来的，原型不同，先转成普通 JSON 再比
const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

const W = loadDataFiles();
const D = W.OWPICK_DATA;
const ROLES = ['tank', 'damage', 'support'];
const SUBS = ['initiator', 'stalwart', 'bruiser', 'sharpshooter', 'flanker', 'specialist', 'recon', 'tactician', 'medic', 'survivor'];
const ids = new Set((D && D.heroes || []).map(h => h.id));
const roleOf = id => D.heroes.find(h => h.id === id).role;
/** 列出不在英雄名单里的 id（去重），用来抓手打错字 */
const unknown = list => [...new Set(list)].filter(id => !ids.has(id));

test('data.js：有英雄名单和 5v5 克制表', () => {
  assert.ok(D, 'data.js 没有挂上 window.OWPICK_DATA');
  assert.ok(Array.isArray(D.heroes) && D.heroes.length >= 30, '英雄太少：' + (D.heroes || []).length);
  assert.ok(Array.isArray(D.matrix));
  assert.match(D.updated || '', /^\d{4}-\d{2}-\d{2}$/, 'updated 应该是 YYYY-MM-DD');
});

test('每个英雄都有 id / cn / role，id 不重复，role 是坦克 / 输出 / 支援', () => {
  const bad = D.heroes.filter(h => !h.id || typeof h.id !== 'string' || !h.cn || !ROLES.includes(h.role));
  eq(bad.map(h => h.id || JSON.stringify(h)), []);
  assert.equal(ids.size, D.heroes.length, '英雄 id 有重复');
  for(const r of ROLES) assert.ok(D.heroes.some(h => h.role === r), '没有' + r + '英雄');
  // 子职业不是必填（新英雄可能没有），有的话得是认识的，不然阵容风格的默认值查不到
  eq(D.heroes.filter(h => h.sub && !SUBS.includes(h.sub)).map(h => h.id + ':' + h.sub), []);
});

/** n×n、数值是数字或 null、对角线（自己对自己）是 null、绝对值不超过 lim */
function checkSquare(name, m, lim){
  const n = D.heroes.length;
  assert.equal(m.length, n, name + ' 行数和英雄数不一样');
  m.forEach((row, i) => {
    assert.ok(Array.isArray(row) && row.length === n, `${name} 第 ${i} 行长度 ${row && row.length}，应该是 ${n}`);
    row.forEach((v, j) => {
      if(v === null) return;
      assert.ok(typeof v === 'number' && Number.isFinite(v), `${name}[${i}][${j}] 不是数字：${v}`);
      assert.ok(Math.abs(v) <= lim, `${name}[${D.heroes[i].id}][${D.heroes[j].id}] = ${v}，超出 ±${lim}`);
    });
    assert.equal(row[i], null, `${name} 对角线（${D.heroes[i].id} 对自己）应该是 null`);
  });
  // 至少一半英雄有数据（新英雄刚出时整行可能都是 null，这个允许）
  const withData = m.filter(row => row.some(v => v !== null)).length;
  assert.ok(withData >= n / 2, `${name} 只有 ${withData}/${n} 个英雄有数据`);
}
/** 克制表：a 克 b 多少，b 就被 a 克多少（update_data.py 里 M[a][b] = v, M[b][a] = -v） */
function checkAntisym(name, m){
  for(let i = 0; i < m.length; i++) for(let j = 0; j < i; j++){
    const a = m[i][j], b = m[j][i];
    assert.equal(a === null, b === null, `${name}：${D.heroes[i].id}/${D.heroes[j].id} 一边有数据一边没有`);
    if(a !== null) assert.ok(Math.abs(a + b) < 1e-9, `${name}：${D.heroes[i].id} 对 ${D.heroes[j].id} 是 ${a}，反过来是 ${b}，应该正好相反`);
  }
}

test('matrix（5v5 克制表）是 n×n、正反相反、数值在 ±50 以内', () => {
  checkSquare('matrix', D.matrix, 50);
  checkAntisym('matrix', D.matrix);
});

test('matrix6（6v6 克制表）有的话形状同上', () => {
  if(D.matrix6 == null) return;   // 6v6 数据抓不到时 update_data.py 不生成，core 会退回 5v5
  checkSquare('matrix6', D.matrix6, 50);
  checkAntisym('matrix6', D.matrix6);
});

test('synergy（搭档协同）有的话是 n×n、左右对称、数值在 ±30 以内', () => {
  if(D.synergy == null) return;
  checkSquare('synergy', D.synergy, 30);
  for(let i = 0; i < D.synergy.length; i++) for(let j = 0; j < i; j++)
    assert.equal(D.synergy[i][j], D.synergy[j][i], `synergy：${D.heroes[i].id} 和 ${D.heroes[j].id} 两个方向不一样`);
});

test('estimated / nodata 里的英雄都在名单里', () => {
  eq(unknown(D.estimated || []), []);
  eq(unknown(D.nodata || []), []);
});

test('stats（版本强度）：5v5 必有，胜率在 30~70、梯队是 S~F', () => {
  if(D.stats == null) return;
  assert.ok(D.stats['5v5'], 'stats 里没有 5v5');
  for(const mode of ['5v5', '6v6']){
    const s = D.stats[mode]; if(!s) continue;
    eq(unknown(Object.keys(s)), [], mode + ' 强度表里有不认识的英雄');
    for(const [id, x] of Object.entries(s)){
      assert.ok(typeof x.wr === 'number' && x.wr >= 30 && x.wr <= 70, `${mode} ${id} 胜率 ${x.wr} 不对劲`);
      if(x.t) assert.match(x.t, /^[SABCDF]$/, `${mode} ${id} 梯队 ${x.t}`);
    }
  }
});

test('rankStats（分段位强度）有的话：8 个段位，每格是 [胜率 30~70, 出场率 0~100] 或 null', () => {
  if(D.rankStats == null) return;
  const r = D.rankStats;
  eq(r.ranks, ['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster']);
  eq(unknown(Object.keys(r.h)), [], '分段位强度里有不认识的英雄');
  assert.ok(Object.keys(r.h).length >= D.heroes.length * 0.8, '英雄太少，可能暴雪官网改版了');
  for(const [id, row] of Object.entries(r.h)){
    assert.equal(row.length, 8, id);
    for(const v of row) if(v) assert.ok(v[0] >= 30 && v[0] <= 70 && v[1] >= 0 && v[1] <= 100, `${id} ${v}`);
  }
});

test('maps：每张图有 id / cn / mode，id 不重复，加成里的英雄都在名单里', () => {
  assert.ok(Array.isArray(D.maps) && D.maps.length > 0, '没有地图数据');
  const mapIds = D.maps.map(m => m.id);
  assert.ok(mapIds.every(x => typeof x === 'string' && x), '有地图没有 id');
  assert.equal(new Set(mapIds).size, mapIds.length, '地图 id 有重复');
  for(const m of D.maps){
    assert.ok(m.cn && m.mode, `地图 ${m.id} 缺 cn 或 mode`);
    assert.ok(m.b && typeof m.b === 'object', `地图 ${m.id} 没有英雄加成 b`);
    eq(unknown(Object.keys(m.b)), [], `地图 ${m.id} 的加成里有不认识的英雄`);
    for(const [id, v] of Object.entries(m.b)) assert.ok(Math.abs(v) <= 20, `地图 ${m.id} ${id} 加成 ${v} 太离谱`);
    if(m.arch) assert.ok(m.arch.length === 3 && m.arch.every(v => v === null || (v >= 30 && v <= 70)), `地图 ${m.id} arch ${m.arch}`);
  }
});

test('info / patches 里的英雄都在名单里，威能只分 minor / major', () => {
  if(D.info){
    eq(unknown(Object.keys(D.info)), []);
    for(const [id, x] of Object.entries(D.info)) for(const p of x.pk || []){
      assert.ok(p[0] === 'minor' || p[0] === 'major', `${id} 威能级别 ${p[0]}`);
      assert.ok(p[1], `${id} 有威能没有英文名`);
    }
  }
  if(D.patches) eq(unknown(Object.keys(D.patches)), []);
});

test('data.json 和 data.js 是同一份（在线数据和本地数据一起生成）', () => {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  assert.equal(j.updated, D.updated);
  eq(j.heroes.map(h => h.id), D.heroes.map(h => h.id));
  eq(j,D,'两份完整数据必须一致');
});

/* ---------- 手写的经验表：英雄 id 有没有打错 ---------- */
test('comps.js（阵容风格）：英雄 id 都在名单里，每项是 3 个 0~3 的数', () => {
  const C = W.OWPICK_COMPS;
  assert.ok(C, 'comps.js 没有挂上 OWPICK_COMPS');
  eq(unknown(Object.keys(C)), []);
  for(const [id, v] of Object.entries(C))
    assert.ok(Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && x >= 0 && x <= 3) && v.some(x => x > 0), `${id}: ${JSON.stringify(v)}`);
});

test('duos.js（6v6 双坦）：英雄 id 都在名单里、都是坦克，分数在 ±3', () => {
  const U = W.OWPICK_DUOS;
  assert.ok(U && U.type && Array.isArray(U.pairs), 'duos.js 形状不对');
  eq(unknown(Object.keys(U.type)), []);
  eq(Object.keys(U.type).filter(id => roleOf(id) !== 'tank'), [], 'type 里有不是坦克的');
  eq(Object.values(U.type).filter(t => t !== 'main' && t !== 'off'), [], 'type 只能是 main / off');
  const pairIds = U.pairs.flatMap(p => [p[0], p[1]]);
  eq(unknown(pairIds), []);
  eq(pairIds.filter(id => roleOf(id) !== 'tank'), [], 'pairs 里有不是坦克的');
  for(const [a, b, v] of U.pairs){
    assert.notEqual(a, b, `pairs 里 ${a} 和自己配对`);
    assert.ok(typeof v === 'number' && Math.abs(v) <= 3, `${a}+${b} 分数 ${v}`);
  }
  const keys = U.pairs.map(([a, b]) => [a, b].sort().join('|'));
  assert.equal(new Set(keys).size, keys.length, 'pairs 里同一对写了两遍');
});

test('perks.js（威能规则）：英雄 id、特征里的英雄、条件名都认识，威能英文名和数据对得上', t => {
  const P = W.OWPICK_PERKS, T = W.OWPICK_PERK_TRAITS;
  assert.ok(P && T, 'perks.js 没有挂上 OWPICK_PERKS / OWPICK_PERK_TRAITS');
  eq(unknown(Object.keys(P)), []);
  for(const [t, x] of Object.entries(T)){
    assert.ok(x.cn, `特征 ${t} 没有中文名`);
    if(x.role) assert.ok(ROLES.includes(x.role), `特征 ${t} 的 role ${x.role}`);
    eq(unknown(x.heroes || []), [], `特征 ${t} 里有不认识的英雄`);
  }
  // 条件：敌方特征、ally_特征、地图模式、地图打法（见 core/recommend.js perkCond）
  const modes = new Set(D.maps.map(m => m.mode));
  const okCond = k => !!T[k] || (k.startsWith('ally_') && !!T[k.slice(5)]) || ['map_poke', 'map_brawl', 'map_dive'].includes(k)
    || modes.has(k) || ['control', 'escort', 'hybrid', 'push', 'flashpoint', 'clash', 'payload-race'].includes(k);
  const badCond = [], badName = [];
  for(const [id, rules] of Object.entries(P)){
    const names = new Set(((D.info && D.info[id] && D.info[id].pk) || []).map(p => p[1]));
    for(const [en, r] of Object.entries(rules)){
      assert.ok(Array.isArray(r) && typeof r[0] === 'number', `${id} ${en} 规则格式不对`);
      for(const k of Object.keys(r[1] || {})) if(!okCond(k)) badCond.push(`${id} ${en}: ${k}`);
      // 威能名要和 OverFast 的英文名一致，对不上的不会给推荐（只是少了推荐，不会出错）；没有威能数据的英雄不查
      if(names.size && !names.has(en)) badName.push(`${id}: ${en}`);
    }
  }
  eq(badCond, [], '有不认识的条件名');
  // 对不上只提醒、不算失败：暴雪改了威能英文名时，每天的数据更新会跑这些测试，不能因为这个把新数据卡住
  if(badName.length) t.diagnostic('提醒：perks.js 里这些威能英文名在 data.js 里找不到（打错字或官方改名了）：' + badName.join('；'));
});

test('guides.js（上手要点 / 站位 / 模式要点）：英雄 id 都在名单里', () => {
  const G = W.OWPICK_GUIDES;
  assert.ok(G, 'guides.js 没有挂上 OWPICK_GUIDES');
  eq(unknown(Object.keys(G)), []);
  for(const [id, g] of Object.entries(G)) assert.ok(g.tag && Array.isArray(g.tips), `${id} 缺 tag 或 tips`);
  if(W.OWPICK_POS) eq(unknown(Object.keys(W.OWPICK_POS)), [], 'OWPICK_POS 里有不认识的英雄');
  if(W.OWPICK_MODE_TIPS) for(const [mode, x] of Object.entries(W.OWPICK_MODE_TIPS))
    eq(Object.keys(x).filter(s => !SUBS.includes(s)), [], `OWPICK_MODE_TIPS.${mode} 里有不认识的子职业`);
});

/* ---------- 真实数据下核心能跑通（不看具体分数，只看不报错、结果像样） ---------- */
test('用真实数据加载核心：initData 成功，推荐 / 形势 / 悬浮窗摘要都能算', () => {
  const {OW, setLineup} = load({data: true});
  assert.equal(OW.data.initData(), true);
  assert.equal(OW.data.HEROES.length, D.heroes.length);
  const tank = D.heroes.find(h => h.role === 'tank').id;
  const dps = D.heroes.filter(h => h.role === 'damage').map(h => h.id);
  const sup = D.heroes.filter(h => h.role === 'support').map(h => h.id);
  setLineup({ally: [tank, dps[0], '', sup[0], ''], enemy: [D.heroes.filter(h => h.role === 'tank')[1].id, dps[2], dps[3], sup[1], sup[2]], me: 1});
  const res = OW.recommend.recList();
  assert.equal(res.enemies.length, 5);
  // 上游改动或平衡补丁后确实可能没有达到阈值的推荐；不强制凑数。
  assert.ok(res.rows.length<=3);
  for(const r of res.rows) assert.ok(Number.isFinite(r.score), r.h.id + ' 推荐分不是数字');
  assert.ok(OW.recommend.deskSummary().lines.includes(res.verdict));
  const plan = OW.recommend.perkPlan(dps[0]);
  if(plan) eq(plan.map(t => t.tier), ['minor', 'major']);
});

test('counterMeta（若存在）与矩阵同形，实测方向独立、旧版镜像可读',()=>{
  if(!D.counterMeta)return;
  const n=D.heroes.length;
  for(const [mode,raw] of [['5v5',D.matrix],['6v6',D.matrix6]]){
    const table=D.counterMeta[mode];if(table==null)continue;
    const observed=D.counterMetaSource?.[mode]==='observed';
    assert.ok(raw && table.length===n);
    table.forEach((row,i)=>{
      assert.equal(row.length,n);
      assert.equal(row[i],null);
      row.forEach((v,j)=>{
        if(v===null){if(!observed)assert.equal(table[j][i],null);return;}
        assert.ok(raw[i][j]!=null && Array.isArray(v) && v.length===(observed?4:3));
        for(let k=0;k<2;k++) if(v[k]!=null){
          assert.ok(Number.isFinite(v[k]) && v[k]>=0 && v[k]<=100);
          if(!observed)assert.ok(Math.abs(v[k]+table[j][i][k]-100)<1e-8);
        }else if(!observed)assert.equal(table[j][i][k],null);
        if(v[2]!=null){
          assert.ok(Number.isInteger(v[2]) && v[2]>=0);
          if(!observed)assert.equal(v[2],table[j][i][2]);
        }
        if(observed) assert.ok(Number.isFinite(v[3]) && Math.abs(v[3])<=50);
      });
    });
  }
});
test('分项数据状态存在时，区分本批刷新、沿用旧数据和不可用',()=>{
  if(!D.datasetStatus)return;
  for(const key of ['counter5v5','counter6v6','stats5v5','stats6v6','rankStats','maps','synergy','patches']){
    const info=D.datasetStatus[key];
    assert.ok(info && ['refreshed','retained','unavailable'].includes(info.status),key);
    if(info.status==='refreshed') assert.equal(info.updatedAt,D.updatedAt,key);
    if(info.status==='unavailable') assert.equal(info.updatedAt,null,key);
    if(info.updatedAt!=null) assert.ok(Number.isFinite(Date.parse(info.updatedAt)),key);
  }
});

test('nexon（韩服分段对阵胜率）：9 档齐全，胜率与权重对称合法', () => {
  const n = D.nexon;
  assert.ok(n && typeof n === 'object', '缺少 nexon 数据');
  assert.equal(n.source, 'https://overwatch.nexon.com/hero/rate/reaper');
  assert.ok(typeof n.season === 'string' && n.season.length > 0);
  assert.match(n.date || '', /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(n.tiers) && n.tiers.length === 9, '应该包含全段位 + 8 个段位');
  for(let t = 0; t < 9; t++){
    const tier = n.tiers[t];
    eq(unknown(Object.keys(tier)), [], `tier ${t} 有不认识的英雄`);
    assert.equal(Object.keys(tier).length, D.heroes.length, `tier ${t} 英雄数不完整`);
    for(const [a, opps] of Object.entries(tier)){
      assert.equal(Object.keys(opps).length, D.heroes.length - 1, `tier ${t} ${a} 对手数不完整`);
      for(const [b, row] of Object.entries(opps)){
        assert.notEqual(a, b);
        assert.ok(Array.isArray(row) && row.length === 2);
        const [wins, weight] = row;
        assert.ok(Number.isFinite(wins) && Number.isFinite(weight) && weight > 0 && wins >= 0 && wins <= weight);
        const rev = tier[b]?.[a];
        assert.ok(rev && Math.abs(rev[1] - weight) < 1e-6 && Math.abs(rev[0] + wins - weight) < 1e-6, `tier ${t} ${a}/${b} 正反权重不对称`);
      }
    }
  }
});
