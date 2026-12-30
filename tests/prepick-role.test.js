'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {load,plain}=require('./load');
const roles=['tank','damage','damage','support','support'];
const allUnknown=s=>s.enemy.forEach(x=>{x.unknown=true;x.thumbUrl='?'});
function fixture(cfg={}){
  const e=load({data:true,cfg:{slots:5,mapOn:false,fill:true,openOn:true,...cfg}});
  e.OW.data.initData();const s=e.setLineup({me:1});allUnknown(s);
  s.boardRoles=roles.slice();s.roleOverride=null;
  return {...e,s,R:e.OW.recommend};
}
test('no heroes selected: own scoreboard role alone activates opening and filters both UIs',()=>{
  for(const [i,role] of roles.entries()){
    const {s,R,OW}=fixture({role:'support',excl:false});
    s.me=i;
    const res=R.recList(), overlay=R.deskSummary(55);
    assert.equal(R.myHero(),'');
    assert.ok(res.ctx.opening);assert.equal(R.prePickRole(),role);
    assert.ok(res.rows.length);assert.ok(res.rows.every(r=>r.h.role===role));
    assert.deepEqual(plain(res.rows.map(r=>r.h.cn)),plain(overlay.picks.map(p=>p.cn)));
    assert.equal(overlay.prePickRole,role);assert.match(R.recSubText(res),/已识别职责/);
    assert.equal(R.swapPlan(res.ctx),null);
  }
});
test('manual override, pool restriction, and already-picked teammates still work',()=>{
  const {s,R,OW}=fixture({poolOnly:true,pool:['ana','ashe','brigitte']});
  s.roleOverride='support';s.ally[3].hero='ana';
  assert.equal(R.prePickRole(),'support');
  assert.deepEqual(plain(R.recList().cands.map(h=>h.id)),['brigitte']);
  assert.equal(R.deskSummary().picks[0].role,'support');
  assert.match(R.recSubText(R.recList()),/手动指定/);
  s.roleOverride='all';assert.equal(R.prePickRole(),'');
  s.roleOverride=null;s.ally[s.me].hero='ashe';
  assert.equal(R.prePickRole(),'');assert.equal(R.recList().personal.roles[0],'damage');
});
test('unknown role, 6v6, clock and enemy transitions do not invent a role',()=>{
  const {s,R,OW}=fixture();
  s.boardRoles=[];s.me=-1;
  assert.equal(R.prePickRole(),'');assert.ok(R.recList().ctx.opening);
  s.roleOverride='tank';assert.equal(R.prePickRole(),'tank');
  OW.cfg.slots=6;assert.equal(R.prePickRole(),'');
  OW.cfg.slots=5;s.roleOverride=null;s.boardRoles=roles;s.me=2;
  s.clock=16;assert.equal(R.recList().ctx.opening,null);
  s.clock=1;s.enemy[0].hero='mercy';assert.equal(R.recList().ctx.opening,null);
});
function glyph(shape,scale=1){
  const w=24*scale,h=28*scale,row=40*scale,data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=(x+.5-w/2)/(12*scale)+.5,b=(y+.5-h/2)/(12*scale)+.5;
    const i=(y*w+x)*4,on=a>=0&&a<1&&b>=0&&b<1&&shape(a,b);
    data.set(on?[245,245,245,255]:[20,133,204,255],i);
  }
  return {data,w,h,row};
}
test('role glyph geometry scales; blank and solid/ambiguous blocks are rejected',()=>{
  const e=load({core:['util']});e.run('core/vision.js');const V=e.OW.vision;
  const shapes={
    tank:(x,y)=>y<.52||Math.abs(x-.5)<.5*(1-(y-.52)/.50),
    damage:(x,y)=>x*3%1>.20&&x*3%1<.80&&(y<.76||y>.86),
    support:(x,y)=>Math.abs(x-.5)<.20||Math.abs(y-.5)<.20,
  };
  for(const scale of [1,2,3]){
    for(const [role,fn] of Object.entries(shapes)){
      const {data,w,h,row}=glyph(fn,scale);
      assert.equal(V.roleGlyph(data,w,h,row),role,role+' @'+scale);
    }
    for(const fn of [()=>false,()=>true,(x,y)=>Math.abs(x-.5)<.14]){
      const {data,w,h,row}=glyph(fn,scale);assert.equal(V.roleGlyph(data,w,h,row),'');
    }
  }
});

test('720p fractional scaling: three narrow bars remain damage without the compressed base',()=>{
  const e=load({core:['util']});e.run('core/vision.js');
  // Shape resembles the small anti-aliased glyph; the bottom line is no longer bright enough.
  const mask=['##.#....##','##.###..##','##.###..##','##.###..##','##.###..##','##.###..##','##..##..##','#...#....#'];
  const w=24,h=28,row=41,data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const on=mask[y-10]?.[x-7]==='#';data.set(on?[245,245,245,255]:[20,133,204,255],(y*w+x)*4);
  }
  assert.equal(e.OW.vision.roleGlyph(data,w,h,row),'damage');
});
