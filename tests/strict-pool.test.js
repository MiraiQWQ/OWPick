/* Strict mode must survive real pool/history changes. Both common UI and
   desktop overlay receive the same explicit empty-state instructions. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {load, plain} = require('./load.js');

function fixture(pool = [], poolOnly = true){
  const env = load({data:true, cfg:{pool, poolOnly, openOn:true, slots:5,
    role:'all', synOn:false, tierOn:false, styleOn:false, famOn:false, mapOn:false}});
  const {OW,setLineup,run} = env;
  assert.equal(OW.data.useData(env.win.OWPICK_DATA,'fixture'),true);
  setLineup({ally:['ashe','mercy'], me:0});
  run('ui/render.js');
  return {...env, Hs:OW.history, R:OW.recommend, ui:OW.ui};
}

function assertStrictEmpty({OW,Hs,R,ui}){
  assert.deepEqual(plain(Hs.poolIds()), []);
  assert.equal(OW.cfg.poolOnly,true);
  assert.equal(Hs.poolOn(),true);
  assert.equal(OW.util.store.get('owpick.cfg', {}).poolOnly,true,'空池严格模式持久化');
  const rec=R.recList();
  assert.equal(rec.rows.length,0);
  assert.equal(rec.cands.length,0);
  const plan=R.swapPlan(rec.ctx);
  assert.equal(plan.alts.length,0);
  assert.equal(plan.kind,'none');
  const s=R.deskSummary(55);
  assert.equal(s.usePool,true);
  assert.equal(s.poolEmpty,true);
  assert.equal(s.picks.length,0);
  assert.match(s.swap.text,/英雄池为空/);
  assert.match(ui.recRowsHtml(rec),/英雄池为空/);
  assert.match(ui.swapHtml(plan),/英雄池为空/);
  assert.match(ui.poolCountText(),/只看英雄池已开启/);
}

function recordAuto(env){
  const {OW,Hs}=env;
  OW.session.state.ally[0].sure=true;
  for(let i=0;i<Hs.HIST_MIN;i++){
    Hs.histNewShot(true);
    Hs.noteMe();
  }
  assert.equal(Hs.autoIn('ashe'),true);
  assert.equal(Hs.inPool('ashe'),true);
}

test('通过设置开关可启用空英雄池，保存并提示配置，只有明确取消才恢复全英雄候选',()=>{
  const env=fixture([],false), {OW,ui,R}=env;
  const events=[];
  OW.on('prefs',key=>events.push(key));
  OW.on('openPool',()=>events.push('openPool'));
  OW.on('toast',x=>events.push(x.msg));
  let change;
  ui.bindPrefs({addEventListener:(name,handler)=>{ if(name==='change') change=handler; }});
  const checkbox={dataset:{pref:'poolOnly'},checked:true};
  change({target:checkbox});
  assert.equal(checkbox.checked,true);
  assert.deepEqual(events,['poolOnly','已开启只看英雄池。英雄池为空，请先添加会玩的英雄','openPool']);
  assertStrictEmpty(env);
  checkbox.checked=false;
  change({target:checkbox});
  assert.equal(OW.cfg.poolOnly,false);
  assert.equal(OW.util.store.get('owpick.cfg',{}).poolOnly,false);
  assert.ok(R.recList().rows.length>0);
  assert.equal(R.deskSummary().poolEmpty,false);
});

test('手动移除最后一名英雄、清空手动英雄池均不关闭严格模式',()=>{
  for(const clear of [h=>h.togglePool('ashe'), h=>h.clearManual()]){
    const env=fixture(['ashe']);
    clear(env.Hs);
    assertStrictEmpty(env);
    env.Hs.togglePool('ashe');
    assert.equal(env.Hs.poolOn(),true);
    assert.deepEqual(plain(env.R.recList().cands.map(h=>h.id)),['ashe']);
  }
});

test('删除全部历史、删除使自动入池不足的单局、排除最后一名自动英雄都保留严格模式',()=>{
  for(const clear of [h=>h.clearHist(), h=>assert.equal(h.deleteGame(0),true), h=>h.togglePool('ashe')]){
    const env=fixture();
    recordAuto(env);
    clear(env.Hs);
    assertStrictEmpty(env);
  }
});

// Run the actual overlay page's script with a minimal DOM implementation.
function overlayRender(summary,detail){
  const html=fs.readFileSync(path.join(__dirname,'../desktop/overlay.html'),'utf8');
  const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  class El {
    constructor(){ this.childNodes=[]; this.style={}; this.classList={add(){},toggle(){},contains(){return false;}}; }
    append(...args){ this.childNodes.push(...args); }
    set textContent(s){ this.childNodes=[String(s)]; }
    get textContent(){ return this.childNodes.map(x=>typeof x==='string'?x:x.textContent).join(''); }
    get firstChild(){ return this.childNodes[0]; }
    addEventListener(){}
  }
  const nodes=new Map();
  let render;
  vm.runInNewContext(code,{
    location:{search:''}, URLSearchParams,
    document:{body:new El(),createElement:()=>new El(),querySelector:key=>{ if(!nodes.has(key)) nodes.set(key,new El()); return nodes.get(key); },addEventListener(){}},
    ov:{onData:fn=>{render=fn;},onToast(){},onAdjust(){}},
    requestAnimationFrame(){},
  });
  render({kind:'result',detail,summary});
  return nodes.get('#body').textContent;
}

test('未标我时悬浮窗精简与详细模式仍明确显示空池配置提示',()=>{
  const env=fixture();
  env.setLineup({enemy:['mercy']});
  const summary=env.R.deskSummary();
  assert.equal(summary.poolEmpty,true);
  assert.equal(summary.me,null);
  for(const detail of ['brief','full']){
    const text=overlayRender(summary,detail);
    assert.match(text,/英雄池为空，请先在主界面添加会玩的英雄/);
    assert.doesNotMatch(text,/暂无明显克制/);
  }
});
