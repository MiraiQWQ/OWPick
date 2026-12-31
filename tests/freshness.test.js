/* 数据新旧和在线数据换地址：core/util.js 的 dataSources、core/data.js 的 dataAge / dataDay / badge / nextRun / localFresh / fetchFirst / loadRemoteData。
   “几天前”按本机日期数，和时区有关：北京和纽约各开一个子进程（设 TZ）算一遍。
   联网全部用假的 fetch，不真的联网。 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {load, plain} = require('./load.js');

const H = (iso) => Date.parse(iso);
/** 最小的一份假数据（useData 只要 heroes 和 matrix 是数组） */
const fakeData = (extra) => Object.assign({version:1, heroes:[{id:'a', en:'A', cn:'甲', role:'tank', sub:'stalwart'}], matrix:[[null]]}, extra);
/** 用假数据当“网页自带的 data.js”启动核心 */
function boot(local, cfg){
  const t = load({globals: local ? {OWPICK_DATA: local} : {}, cfg});
  t.OW.data.initData();
  return t;
}
/** 让上下文里的 Date.now() 固定在某个时刻（badge() 里用的是它） */
const freezeNow = (t, iso) => { require('node:vm').runInContext(`Date.now = () => ${H(iso)};`, t.win); };

/* ---------- 地址列表 ---------- */
test('dataSources：空地址不拉、默认地址用一组（GitHub 打头）、自己填的只用那一个', () => {
  const {OW} = load();
  const U = OW.util;
  assert.deepEqual(plain(U.dataSources('')), []);
  const def = U.dataSources(U.DEFAULT_DATA_URL);
  assert.equal(def.length, 4);
  assert.equal(def[0].url, U.DEFAULT_DATA_URL);
  assert.ok(def.slice(1).every(s => /jsdelivr\.net\/gh\/MiraiQWQ\/OWPick@main\/data\.json$/.test(s.url)), 'jsDelivr 节点都指向仓库里的 data.json');
  // 大小写、首尾空格不同也算默认地址
  assert.equal(U.dataSources('  ' + U.DEFAULT_DATA_URL.toUpperCase() + ' ').length, 4);
  assert.deepEqual(plain(U.dataSources('https://example.com/my.json')), [{name:'自定义地址', url:'https://example.com/my.json'}]);
});
test('旧默认地址（raw.githubusercontent）启动时迁移成默认地址', () => {
  const {OW} = load({cfg: {dataUrl: 'https://raw.githubusercontent.com/MiraiQWQ/OWPick/main/data.json'}});
  assert.equal(OW.cfg.dataUrl, OW.util.DEFAULT_DATA_URL);
});

/* ---------- 生成时间、下一次定时任务、是不是最新一批 ---------- */
test('dataTime：有 updatedAt 用它，没有就按 updated 那天 UTC 12:00 估，都没有是 NaN', () => {
  const {OW} = load();
  const D = OW.data;
  assert.equal(D.dataTime({updated:'2026-12-15', updatedAt:'2026-12-15T15:04:00+00:00'}), H('2026-12-15T15:04:00Z'));
  assert.equal(D.dataTime({updated:'2026-12-15'}), H('2026-12-15T12:00:00Z'));
  assert.ok(Number.isNaN(D.dataTime({})));
  assert.ok(Number.isNaN(D.dataTime(null)));
  assert.equal(D.dataAge({}), null, '没有日期时几天前是 null');
});
test('nextRun：生成之后的下一个 UTC 20:17', () => {
  const {OW} = load();
  const D = OW.data;
  assert.equal(D.nextRun(H('2026-12-15T15:04:00Z')), H('2026-12-15T20:17:00Z'));
  assert.equal(D.nextRun(H('2026-12-15T20:17:00Z')), H('2026-12-16T20:17:00Z'), '正好在 20:17 生成的，下一次是第二天');
  assert.equal(D.nextRun(H('2026-12-15T21:00:00Z')), H('2026-12-16T20:17:00Z'));
});
test('localFresh：自带数据还没到下一次定时任务就算最新；换成在线数据后不算', () => {
  const local = fakeData({updated:'2026-12-15', updatedAt:'2026-12-15T15:04:00+00:00'});
  const t = boot(local);
  const D = t.OW.data;
  assert.equal(D.localFresh(H('2026-12-15T19:00:00Z')), true);
  assert.equal(D.localFresh(H('2026-12-15T21:00:00Z')), false);
  D.useData(fakeData({updated:'2026-12-16'}), '在线');
  assert.equal(D.localFresh(H('2026-12-15T19:00:00Z')), false, '当前用的已经不是自带 data.js');
  // 没有自带数据
  assert.equal(boot(null).OW.data.localFresh(H('2026-12-15T19:00:00Z')), false);
});

/* ---------- 几天前：北京、纽约各算一遍 ---------- */
const LOAD = JSON.stringify(path.join(__dirname, 'load.js'));
/** 在指定时区的子进程里算 dataAge / dataDay，返回 [{age, day}] */
function inZone(tz, cases){
  const code = `
    const {load} = require(${LOAD});
    const {OW} = load();
    const out = ${JSON.stringify(cases)}.map(([d, now]) => ({age: OW.data.dataAge(d, Date.parse(now)), day: OW.data.dataDay(d)}));
    process.stdout.write(JSON.stringify(out));`;
  return JSON.parse(execFileSync(process.execPath, ['-e', code], {env: {...process.env, TZ: tz}}).toString());
}
test('dataAge / dataDay 按本机日期数：北京和纽约', () => {
  const fresh = {updated:'2026-12-16', updatedAt:'2026-12-16T09:18:00+00:00'};   // 北京 12-16 17:18，纽约 12-16 04:18
  const old = {updated:'2026-12-12'};                                           // 没有 updatedAt，按 12-12 12:00Z 估
  const cases = [
    [fresh, '2026-12-16T14:00:00Z'],   // 北京 12-16 22:00 / 纽约 12-16 09:00
    [fresh, '2026-12-16T17:00:00Z'],   // 北京已经 12-17 01:00 / 纽约还是 12-16 12:00
    [old,   '2026-12-16T14:00:00Z'],
    [old,   '2026-12-15T14:00:00Z'],
  ];
  const bj = inZone('Asia/Shanghai', cases), ny = inZone('America/New_York', cases);
  assert.deepEqual(bj.map(x => x.age), [0, 1, 4, 3]);
  assert.deepEqual(ny.map(x => x.age), [0, 0, 4, 3]);
  assert.equal(bj[0].day, '12-16');
  assert.equal(ny[0].day, '12-16');
  assert.equal(bj[2].day, '12-12');
});

/* ---------- 数据标签 ---------- */
test('badge：今天 / 昨天 / N 天前，超过 3 天变黄，在线也失败了才加失败提示', async () => {
  const t = boot(fakeData({updated:'2026-12-10', updatedAt:'2026-12-10T12:00:00Z'}));
  const D = t.OW.data;
  freezeNow(t, '2026-12-11T12:00:00Z');
  assert.match(D.badge().text, /（昨天）/);
  assert.equal(D.badge().old, false);
  freezeNow(t, '2026-12-13T12:00:00Z');
  assert.equal(D.badge().old, false, '正好 3 天不算旧');
  freezeNow(t, '2026-12-14T12:00:00Z');
  const b = D.badge();
  assert.equal(b.old, true);
  assert.match(b.text, /4 天前/);
  assert.match(b.tip, /4 天没更新/);
  assert.doesNotMatch(b.text, /获取失败/, '还没试过在线数据，不说失败');
  // 在线全部失败
  t.win.fetch = () => Promise.reject(new Error('断网'));
  assert.equal(await D.loadRemoteData(), false);
  assert.match(D.badge().text, /在线数据获取失败，正在用旧数据/);
  assert.match(D.status, /在线数据获取失败/);
});

/* ---------- 换地址：fetchFirst ---------- */
/** 假的 fetch：按地址决定怎么回。{status, body, delay, hang}；hang = 一直不回，直到被取消 */
function fakeFetch(t, plan){
  const calls = [];
  t.win.fetch = (url, {signal} = {}) => {
    const p = plan[url] || {status: 404};
    const rec = {url, at: Date.now(), aborted: false};
    calls.push(rec);
    return new Promise((resolve, reject) => {
      const abort = () => { rec.aborted = true; reject(Object.assign(new Error('aborted'), {name: 'AbortError'})); };
      if(signal){ if(signal.aborted) return abort(); signal.addEventListener('abort', abort); }
      if(p.hang) return;
      setTimeout(() => resolve({ok: p.status === 200, status: p.status, json: async () => p.body}), p.delay || 0);
    });
  };
  return calls;
}
const SRC = [{name:'GitHub', url:'g'}, {name:'甲', url:'j1'}, {name:'乙', url:'j2'}, {name:'丙', url:'j3'}];
const good = fakeData({updated:'2026-12-16'});

test('fetchFirst：第一个很快拿到就只发一个请求', async () => {
  const t = load();
  const calls = fakeFetch(t, {g: {status: 200, body: good}});
  const r = await t.OW.data.fetchFirst(SRC, {wait: 200, ms: 1000});
  assert.equal(r.src.name, 'GitHub');
  assert.equal(calls.length, 1);
});
test('fetchFirst：第一个卡住，等够 wait 再试后面的，谁先到用谁，卡住的被取消', async () => {
  const t = load();
  const calls = fakeFetch(t, {g: {hang: true}, j1: {status: 200, body: good, delay: 60}, j2: {status: 200, body: good, delay: 5}, j3: {hang: true}});
  const t0 = Date.now();
  const r = await t.OW.data.fetchFirst(SRC, {wait: 80, ms: 2000});
  assert.equal(r.src.name, '乙');
  assert.ok(Date.now() - t0 >= 75, '先等第一个');
  assert.equal(calls.find(c => c.url === 'g').aborted, true);
  assert.equal(calls.find(c => c.url === 'j3').aborted, true);
});
test('fetchFirst：第一个直接失败就马上试后面的，不等满 wait', async () => {
  const t = load();
  fakeFetch(t, {g: {status: 404}, j1: {status: 200, body: good}});
  const t0 = Date.now();
  const r = await t.OW.data.fetchFirst(SRC, {wait: 1500, ms: 2000});
  assert.equal(r.src.name, '甲');
  assert.ok(Date.now() - t0 < 500);
});
test('fetchFirst：格式不对的不算，跳过它用后面格式对的', async () => {
  const t = load();
  fakeFetch(t, {g: {status: 200, body: {hello: 1}}, j1: {status: 503}, j2: {status: 200, body: good, delay: 20}});
  const r = await t.OW.data.fetchFirst(SRC, {wait: 50, ms: 1000});
  assert.equal(r.src.name, '乙');
});
test('fetchFirst：全部失败时报错，列出每个地址怎么失败的；超时写“连接超时”', async () => {
  const t = load();
  fakeFetch(t, {g: {hang: true}, j1: {status: 404}, j2: {status: 503}, j3: {status: 200, body: {}}});
  await assert.rejects(t.OW.data.fetchFirst(SRC, {wait: 30, ms: 150}), e => {
    for(const s of ['GitHub 连接超时', '甲 HTTP 404', '乙 HTTP 503', '丙 格式不对']) assert.ok(e.message.includes(s), e.message);
    return true;
  });
  // 只有一个地址（自己填的）时，错误不带名字
  const t2 = load();
  fakeFetch(t2, {x: {status: 500}});
  await assert.rejects(t2.OW.data.fetchFirst([{name:'自定义地址', url:'x'}], {ms: 200}), /^Error: HTTP 500$/);
});

/* ---------- loadRemoteData ---------- */
test('loadRemoteData：拿到更新的就换上并写明来源；比本地旧的不替换', async () => {
  const t = boot(fakeData({updated:'2026-12-15'}));
  const D = t.OW.data, U = t.OW.util;
  fakeFetch(t, {[U.DEFAULT_DATA_URL]: {status: 404}, [U.DATA_SOURCES[2].url]: {status: 200, body: fakeData({updated:'2026-12-16', updatedAt:'2026-12-16T09:18:00Z'})}});
  assert.equal(await D.loadRemoteData(), true);
  assert.equal(D.DATA.updated, '2026-12-16');
  assert.match(D.status, /已更新：2026-12-1[67]（jsDelivr·Fastly）/);
  assert.match(D.badgeText(), / · 在线$/);
  // 再来一份更旧的：不替换
  fakeFetch(t, {[U.DEFAULT_DATA_URL]: {status: 200, body: fakeData({updated:'2026-12-14'})}});
  assert.equal(await D.loadRemoteData(), false);
  assert.equal(D.DATA.updated, '2026-12-16');
  assert.match(D.status, /本地数据更新，未替换（GitHub 上是/);
});
test('loadRemoteIfStale：自带数据是最新一批就不联网；自己填了地址照常拉', async () => {
  const now = new Date().toISOString();   // 刚生成的自带数据
  const t = boot(fakeData({updated: now.slice(0, 10), updatedAt: now}));
  const calls = fakeFetch(t, {});
  assert.equal(await t.OW.data.loadRemoteIfStale(), false);
  assert.equal(calls.length, 0, '没有发请求');
  assert.match(t.OW.data.status, /已是最新/);
  const t2 = boot(fakeData({updated: now.slice(0, 10), updatedAt: now}), {dataUrl: 'https://example.com/my.json'});
  const calls2 = fakeFetch(t2, {});
  await t2.OW.data.loadRemoteIfStale();
  assert.deepEqual(calls2.map(c => c.url), ['https://example.com/my.json']);
});

/* ---------- 同日多批次、缓存保护和完整性校验 ---------- */
const batch=(time,extra={})=>fakeData({updated:time.slice(0,10),updatedAt:time,...extra});
const cache=(t,d)=>t.win.localStorage.setItem('owpick.remoteData',JSON.stringify(d));
test('批次时间按时区和秒比较；同日旧日期格式不能覆盖精确时刻，跨日仍兼容',()=>{
  const D=load().OW.data;
  const full=batch('2026-12-16T03:00:00Z');
  assert.equal(D.compareFreshness(batch('2026-12-15T22:00:00-05:00'),full),0);
  assert.equal(D.compareFreshness(batch('2026-12-16T02:59:59Z'),full),-1);
  assert.equal(D.compareFreshness(fakeData({updated:'2026-12-16'}),full),-1);
  assert.equal(D.compareFreshness(full,fakeData({updated:'2026-12-16'})),1);
  assert.equal(D.compareFreshness(fakeData({updated:'2026-12-17'}),full),1);
  assert.equal(D.compareFreshness(fakeData({}),full),-1);
});
test('同日旧 CDN 最先响应时，立即试其他节点并接受同日较新批次',async()=>{
  const current=batch('2026-12-16T09:00:00Z');
  const t=boot(current),D=t.OW.data,U=t.OW.util;
  const calls=fakeFetch(t,{
    [U.DEFAULT_DATA_URL]:{status:200,body:batch('2026-12-16T08:00:00Z')},
    [U.DATA_SOURCES[1].url]:{status:200,body:batch('2026-12-16T09:00:00Z')},
    [U.DATA_SOURCES[2].url]:{status:200,body:batch('2026-12-16T10:00:00Z'),delay:20},
    [U.DATA_SOURCES[3].url]:{status:404},
  });
  assert.equal(await D.loadRemoteData(),true);
  assert.equal(D.DATA.updatedAt,'2026-12-16T10:00:00Z');
  assert.equal(JSON.parse(t.win.localStorage.getItem('owpick.remoteData')).updatedAt,D.DATA.updatedAt);
  assert.ok(calls.some(c=>c.url===U.DATA_SOURCES[2].url));
  assert.match(D.status,/jsDelivr·Fastly/);
});
test('同批节点也不能提前取消更新节点；首次无旧批次时仍只需一个有效请求',async()=>{
  const current=batch('2026-12-16T09:00:00Z');
  const t=boot(current),D=t.OW.data,U=t.OW.util;
  fakeFetch(t,{
    [U.DEFAULT_DATA_URL]:{status:200,body:current},
    [U.DATA_SOURCES[2].url]:{status:200,body:batch('2026-12-16T10:00:00Z'),delay:10},
  });
  assert.equal(await D.loadRemoteData(),true);
  assert.equal(D.DATA.updatedAt,'2026-12-16T10:00:00Z');
  const first=boot(null), U2=first.OW.util;
  const calls=fakeFetch(first,{[U2.DEFAULT_DATA_URL]:{status:200,body:current}});
  assert.equal(await first.OW.data.loadRemoteData(),true);
  assert.equal(calls.length,1);
});
test('启动优先较新有效缓存；全部服务器失败或更旧时不退回早批缓存',async()=>{
  const local=batch('2026-12-16T08:00:00Z');
  const newer=batch('2026-12-16T10:00:00Z');
  const t=load({globals:{OWPICK_DATA:local}}),D=t.OW.data,U=t.OW.util;
  cache(t,newer);assert.equal(D.initData(),true);assert.equal(D.DATA.updatedAt,newer.updatedAt);
  cache(t,batch('2026-12-16T09:00:00Z'));
  fakeFetch(t,{[U.DEFAULT_DATA_URL]:{status:404}});
  assert.equal(await D.loadRemoteData(),false);assert.equal(D.DATA.updatedAt,newer.updatedAt);
  fakeFetch(t,{[U.DEFAULT_DATA_URL]:{status:200,body:local}});
  assert.equal(await D.loadRemoteData(),false);assert.equal(D.DATA.updatedAt,newer.updatedAt);
  assert.match(D.status,/未替换/);
});
test('并行更新较早请求迟到不能覆盖较新的结果和缓存',async()=>{
  const t=boot(batch('2026-12-16T08:00:00Z'),{dataUrl:'https://example.com/my.json'});
  const D=t.OW.data;
  fakeFetch(t,{'https://example.com/my.json':{status:200,body:batch('2026-12-16T09:00:00Z'),delay:60}});
  const earlier=D.loadRemoteData();
  fakeFetch(t,{'https://example.com/my.json':{status:200,body:batch('2026-12-16T10:00:00Z'),delay:5}});
  assert.equal(await D.loadRemoteData(),true);
  assert.equal(await earlier,false);
  assert.equal(D.DATA.updatedAt,'2026-12-16T10:00:00Z');
  assert.equal(JSON.parse(t.win.localStorage.getItem('owpick.remoteData')).updatedAt,D.DATA.updatedAt);
});
test('远端坏矩阵/英雄列表/可选表拒绝原子替换，并继续备用节点',async()=>{
  const t=boot(batch('2026-12-16T08:00:00Z')),D=t.OW.data,U=t.OW.util;
  cache(t,D.DATA);
  const malformed=[
    {matrix:[]}, {matrix:[[]]}, {matrix:[[NaN]]}, {matrix:[[1]]}, {matrix:[['bad']]},
    {heroes:[{id:'constructor',cn:'坏',role:'tank'}]},
    {heroes:[{id:'a',cn:'甲',role:'tank'},{id:'a',cn:'重复',role:'damage'}],matrix:[[null,null],[null,null]]},
    {matrix6:[[]]}, {synergy:[['0']]}, {counterMeta:{'5v5':[[]]}},
    {stats:{'5v5':{a:{wr:'51'}}}}, {rankStats:{h:{a:'bad'}}},
    {maps:[{id:'m',cn:'图',mode:'control',b:null}]}, {patches:{a:'bad'}},
    {info:{a:{pk:'bad'}}},
  ];
  for(const bad of malformed){
    const before=D.DATA;
    const sent=batch('2026-12-16T09:00:00Z',bad);
    fakeFetch(t,{[U.DEFAULT_DATA_URL]:{status:200,body:sent}});
    // useData rejection is atomic as well (same path the actual init/refresh uses)
    assert.equal(D.useData(sent,'坏格式'),false,JSON.stringify(bad));
    assert.equal(await D.loadRemoteData(),false,JSON.stringify(bad));
    assert.equal(D.DATA,before);
    assert.equal(D.M('a','a'),null);
    assert.equal(JSON.parse(t.win.localStorage.getItem('owpick.remoteData')).updatedAt,before.updatedAt);
  }
  fakeFetch(t,{
    [U.DEFAULT_DATA_URL]:{status:200,body:batch('2026-12-16T09:00:00Z',{matrix:[[]]})},
    [U.DATA_SOURCES[1].url]:{status:200,body:batch('2026-12-16T10:00:00Z')},
  });
  assert.equal(await D.loadRemoteData(),true);
  assert.equal(D.DATA.updatedAt,'2026-12-16T10:00:00Z');
});
test('本地坏可选表不得作为有效缓存的回退；坏缓存也不得替换本地',()=>{
  const invalid=batch('2026-12-16T10:00:00Z',{matrix6:[[]],maps:'broken',patches:{a:'bad'}});
  const valid=batch('2026-12-16T09:00:00Z');
  const t=load({globals:{OWPICK_DATA:invalid}});cache(t,valid);
  const D=t.OW.data;assert.equal(D.initData(),true);
  assert.equal(D.DATA.updatedAt,valid.updatedAt);
  assert.equal(D.has6(),false);assert.deepEqual(plain(D.mapList()),[]);assert.deepEqual(plain(D.heroPatches('a')),[]);
  const t2=load({globals:{OWPICK_DATA:valid}});cache(t2,invalid);
  assert.equal(t2.OW.data.initData(),true);assert.equal(t2.OW.data.DATA.updatedAt,valid.updatedAt);
});

test('韩服数据校验：坏格式被拦截，同日仅刷新韩服日期会触发在线更新，旧包不覆盖较新本地韩服数据', async () => {
  const mkNexon = (date, win = 52) => ({
    source: 'https://overwatch.nexon.com/hero/rate/reaper',
    season: '0x0630000000000323',
    date,
    tiers: Array.from({length: 9}, () => ({a: {b: [win, 100]}, b: {a: [100 - win, 100]}})),
  });
  const base = (time, nexon) => ({
    version: 1,
    updated: time.slice(0, 10),
    updatedAt: time,
    heroes: [{id: 'a', en: 'A', cn: '甲', role: 'tank'}, {id: 'b', en: 'B', cn: '乙', role: 'damage'}],
    matrix: [[null, 0], [0, null]],
    ...(nexon ? {nexon} : {}),
  });
  const t = boot(base('2026-12-30T10:00:00Z', mkNexon('2026-12-30', 52)));
  const D = t.OW.data, U = t.OW.util;
  assert.equal(D.matchup('a', 'b'), 52);
  // 坏格式 nexon（只有 1 档或胜场超过权重）必须被拒绝
  assert.equal(D.useData(base('2026-12-31T10:00:00Z', {source: 'https://overwatch.nexon.com/hero/rate/reaper', date: '2026-12-31', tiers: []}), 'bad'), false);
  assert.equal(D.useData(base('2026-12-31T10:00:00Z', mkNexon('2026-12-31', 120)), 'bad'), false);
  // 同一 updatedAt 但 nexon.date 更新：compareFreshness 判定为更新并拉取替换
  const newerNexon = base('2026-12-30T10:00:00Z', mkNexon('2026-12-31', 55));
  assert.equal(D.compareFreshness(newerNexon, D.DATA), 1);
  fakeFetch(t, {[U.DEFAULT_DATA_URL]: {status: 200, body: newerNexon}});
  assert.equal(await D.loadRemoteData(), true);
  assert.ok(Math.abs(D.matchup('a', 'b') - 55) < 1e-9);
  // 新批次在线包如果没有 nexon，仍保留本地较新的 nexon
  const noNexonNewer = base('2027-01-01T10:00:00Z');
  assert.equal(D.useData(noNexonNewer, 'remote'), true);
  assert.ok(Math.abs(D.matchup('a', 'b') - 52) < 1e-9);
});
