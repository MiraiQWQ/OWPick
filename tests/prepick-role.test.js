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
test('知道职责但没识别敌人时触发开局推荐并按职责筛选，识别敌人后切换对位推荐',()=>{
  const {s,R}=fixture();
  assert.equal(R.prePickRole(),'damage');
  const open=R.recList();
  assert.ok(open.opening);
  assert.ok(open.rows.length);
  assert.ok(open.rows.every(r=>r.h.role==='damage'));
  s.enemy[0].hero='ana';
  const live=R.recList();
  assert.ok(!live.opening);
  assert.ok(live.rows.every(r=>r.h.role==='damage'));
  s.roleOverride='tank';
  assert.equal(R.recList().role,'tank');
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
