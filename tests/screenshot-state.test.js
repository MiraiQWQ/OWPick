/* Screenshot state regression tests. Load real session, map OCR and history
   scripts; fake only image canvases, portrait output and OCR worker results. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, plain} = require('./load');
const deferred = () => { let resolve; const promise=new Promise(r=>resolve=r); return {promise,resolve}; };
const sleep = ms => new Promise(r=>setTimeout(r,ms));
async function until(fn){
  for(let i=0;i<100;i++){ if(fn()) return; await sleep(5); }
  assert.fail('timed out waiting for screenshot/OCR');
}
const OLD = {
  ally:['ashe','ana','dva','cassidy','lucio'],
  enemy:['mercy','soldier-76','widowmaker','roadhog','kiriko'],
};
const NEW = {
  ally:['zarya','tracer','pharah','kiriko','juno'],
  enemy:['tracer','pharah','sombra','zarya','kiriko'],
};

function fixture({cfg={},recognize=async()=>'',builtin=null,imageLoader=null}={}){
  const env=load({data:true,cfg:{slots:5,rects:{},autoLoc:false,mapAuto:true,mapOn:true,openOn:false,...cfg}});
  const {OW,win}=env;
  OW.data.initData();
  const calls=[];
  OW.util.newCanvas=(width,height)=>{
    const canvas={width,height,getContext:()=>({
      drawImage(img){ canvas.frame=img.frame; },
      getImageData:(_x,_y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}), putImageData(){},
    })};
    return canvas;
  };
  if(imageLoader){
    win.URL={createObjectURL:x=>x,revokeObjectURL(){}};
    OW.util.loadImg=imageLoader;
  }
  OW.vision={
    TH_LO:.6, boxesFor:(team,_rects,n)=>Array.from({length:n},(_,i)=>[team,i]),
    detectMe:()=>0, useBuiltin:()=>!!builtin, loadBuiltin:()=>builtin, tplCount:()=>1,
    isSure:r=>!r.dead&&!r.unknown, matchBox([team,i],src){
      const frame=src.frame, slot=frame[team][i]||'';
      const r=typeof slot==='string'?{hero:slot,unknown:!slot}:slot;
      return {...r,score:.9,thumb:{toDataURL:()=> 'avatar'}};
    },
  };
  win.Tesseract={createWorker:async()=>({
    setParameters:async()=>{},
    recognize:async canvas=>{ calls.push(canvas.frame); return {data:{text:await recognize(canvas.frame)}}; },
  })};
  env.run('core/mapocr.js');
  env.run('core/session.js');
  env.run('ui/render.js');
  const Ss=OW.session;
  const recognized=[];
  OW.on('recognized',info=>recognized.push(info));
  return {...env,Ss,recognized,calls,
    seed(frame){ for(const team of ['ally','enemy']) frame[team].forEach((hero,i)=>{ Ss.state[team][i].hero=hero; }); },
    image(frame){ return {width:100,height:100,frame}; },
    async shot(frame){
      const count=recognized.length;
      assert.equal(Ss.setSource(this.image(frame)),true);
      await until(()=>recognized.length>count);
      return recognized.at(-1);
    },
  };
}

test('确认新局：同槽阵亡头像不沿用上局英雄，角落猜测只是待确认',async()=>{
  const t=fixture({cfg:{mapAuto:false}});
  t.seed(OLD);
  // Enemy slot 0 now Tracer, not Mercy. Three other live opponents changed.
  const result=await t.shot({...NEW,enemy:[{dead:true,guess:'tracer'},...NEW.enemy.slice(1)]});
  assert.equal(result.sw.newMatch,true);
  const slot=t.Ss.state.enemy[0];
  assert.equal(slot.hero,'tracer');
  assert.equal(slot.kept,false);
  assert.equal(slot.guessed,true);
  assert.equal(slot.sure,false);
  assert.equal(t.Ss.needsCheck(slot),true);
  assert.equal(t.OW.recommend.recCtx().enemies.includes('mercy'),false);
  assert.equal(t.OW.recommend.recCtx().enemies.includes('tracer'),true);
});

test('同局阵亡仍可暂沿用本局头像；新局没有可用猜测时清空',async()=>{
  const t=fixture({cfg:{mapAuto:false}});
  t.seed(OLD);
  let result=await t.shot({...OLD,enemy:[{dead:true,guess:''},...OLD.enemy.slice(1)]});
  assert.equal(result.sw,null);
  assert.equal(t.Ss.state.enemy[0].hero,'mercy');
  assert.equal(t.Ss.state.enemy[0].kept,true);
  result=await t.shot({...NEW,enemy:[{dead:true,guess:''},...NEW.enemy.slice(1)]});
  assert.equal(result.sw.newMatch,true);
  assert.equal(t.Ss.state.enemy[0].hero,'');
  assert.equal(t.Ss.state.enemy[0].kept,false);
  assert.equal(t.Ss.needsCheck(t.Ss.state.enemy[0]),true);
});

test('进入新局待选英雄界面时，上一次自动地图不可用于本局；OCR 全部失败也不恢复旧图',async()=>{
  const t=fixture();
  t.seed(OLD); t.OW.data.setMap('ilios','auto');
  const result=await t.shot({ally:OLD.ally,enemy:Array(5).fill('')});
  assert.equal(result.sw.newMatch,true,'上局已认出敌人、当前回到全问号意味着不再是可靠的上局阵容');
  await until(()=>t.calls.length===t.OW.mapocr.MAP_TRIES.length);
  await sleep(10);
  assert.equal(t.OW.cfg.map,'');
  assert.equal(t.OW.data.mapActive(),false);
});

test('自动地图只在本截图识别到时生效；同局手选地图保持，确认换局后可自动选新地图',async()=>{
  const t=fixture({recognize:async()=> 'CONTROL | ILIOS'});
  t.seed(OLD); t.OW.data.setMap('busan','auto');
  await t.shot(OLD);
  await until(()=>t.OW.cfg.map==='ilios');
  assert.equal(t.OW.cfg.mapSource,'auto');
  t.OW.data.setMap('busan');
  const calls=t.calls.length;
  await t.shot(OLD);
  await sleep(20);
  assert.equal(t.OW.cfg.map,'busan');
  assert.equal(t.OW.cfg.mapSource,'manual');
  assert.equal(t.calls.length,calls,'手选图不被同局后续 OCR 覆盖');
  const result=await t.shot(NEW);
  assert.equal(result.sw.newMatch,true);
  await until(()=>t.OW.cfg.map==='ilios');
  assert.equal(t.OW.cfg.mapSource,'auto');
});

test('正在认图时，手选新地图后旧 OCR 不能覆盖它',async()=>{
  const pending=deferred();
  const t=fixture({recognize:()=>pending.promise});
  await t.shot(OLD);
  await until(()=>t.calls.length===1);
  t.OW.data.setMap('busan');
  pending.resolve('CONTROL | ILIOS');
  await sleep(20);
  assert.equal(t.OW.cfg.map,'busan');
  assert.equal(t.OW.cfg.mapSource,'manual');
});

test('通过设置关闭自动认图后，即便旧 OCR 返回有效地图也不能应用',async()=>{
  const pending=deferred();
  const t=fixture({recognize:()=>pending.promise});
  await t.shot(OLD);
  await until(()=>t.calls.length===1);
  t.OW.ui.setPref('mapAuto',false);
  pending.resolve('CONTROL | ILIOS');
  await sleep(20);
  assert.equal(t.OW.cfg.mapAuto,false);
  assert.equal(t.OW.cfg.map,'');
});

test('清空阵容取消旧截图地图任务（并清空已选地图）',async()=>{
  const pending=deferred();
  const t=fixture({recognize:()=>pending.promise});
  await t.shot(OLD);
  await until(()=>t.calls.length===1);
  t.Ss.clearLineup();
  pending.resolve('CONTROL | ILIOS');
  await sleep(20);
  assert.equal(t.Ss.src,null);
  assert.equal(t.OW.cfg.map,'');
  assert.equal(t.OW.recommend.recList().rows.length,0);
  t.OW.data.setMap('busan');
  t.Ss.clearLineup();
  assert.equal(t.OW.cfg.map,'');
});

test('慢 OCR 的上张图不能覆盖下张图地图选择',async()=>{
  const first=deferred(), second=deferred();
  const t=fixture({recognize:frame=>frame===OLD?first.promise:second.promise});
  await t.shot(OLD);
  await until(()=>t.calls.length===1);
  await t.shot(NEW);
  await until(()=>t.calls.length===2);
  second.resolve('CONTROL | BUSAN');
  await until(()=>t.OW.cfg.map==='busan');
  first.resolve('CONTROL | ILIOS');
  await sleep(20);
  assert.equal(t.OW.cfg.map,'busan');
});

test('连拍时模板尚未加载，只有最新截图识别并写入一次真实历史',async()=>{
  const loading=deferred();
  const t=fixture({cfg:{mapAuto:false},builtin:loading.promise});
  assert.equal(t.Ss.setSource(t.image(OLD)),true);
  const firstId=t.Ss.shotId;
  assert.equal(t.Ss.setSource(t.image(NEW)),true);
  assert.ok(t.Ss.shotId>firstId);
  loading.resolve();
  await until(()=>t.recognized.length>0); await sleep(60);
  assert.equal(t.recognized.length,1);
  assert.equal(t.recognized[0].shotId,t.Ss.shotId);
  assert.equal(t.Ss.state.ally[0].hero,NEW.ally[0]);
  assert.equal(t.OW.history.hist.games.length,1);
  assert.deepEqual(plain(t.OW.history.hist.games[0].shots.map(x=>x[1])),[NEW.ally[0]]);
});

test('重新识别正在加载的新截图只记录一次，而且不丢失新局检测',async()=>{
  const loading=deferred();
  const t=fixture({cfg:{mapAuto:false},builtin:loading.promise});
  t.seed(OLD);
  t.Ss.setSource(t.image(NEW));
  const done=t.Ss.rerun();
  loading.resolve();
  const result=await done;
  assert.equal(result.sw.newMatch,true);
  assert.equal(t.recognized.length,1);
  assert.deepEqual(plain(t.OW.history.hist.games[0].shots.map(x=>x[1])),[NEW.ally[0]]);
});

test('连续两次读取图片，后提交的图先解码成功时，旧图即使随后加载完成也不覆盖',async()=>{
  const first=deferred(), second=deferred();
  const t=fixture({cfg:{mapAuto:false},imageLoader:blob=>blob==='first'?first.promise:second.promise});
  const a=t.Ss.takeImage('first','旧图'), b=t.Ss.takeImage('second','新图');
  second.resolve(t.image(NEW));
  assert.equal(await b,true);
  first.resolve(t.image(OLD));
  assert.equal(await a,undefined,'stale request is distinct from no-board failure');
  await until(()=>t.recognized.length>0);
  assert.equal(t.recognized.length,1);
  assert.equal(t.Ss.state.ally[0].hero,NEW.ally[0]);
});

test('桌面截图回调只用最新已解码截图的 shotId 完成悬浮窗，忽略旧失败及结果',async()=>{
  const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../desktop/app.html'),'utf8');
  // Actual desktop event bindings up to the next (unrelated) desk callback.
  const start=source.indexOf('let shotPending ='), end=source.indexOf('  desk.onPage(',start);
  assert.ok(start>=0 && end>start);
  const events={}, results=[], failures=[], reads=[deferred(),deferred(),deferred()];
  let receive, idx=0;
  const noop=()=>{}, Ss={takeImage:()=>reads[idx++].promise,shotId:0};
  vm.runInNewContext(source.slice(start,end)+'}',{
    OW:{on:(name,fn)=>{events[name]=fn;}}, Ss, Blob:class {},
    desk:{onShot:fn=>{receive=fn;},noBoard:()=>failures.push(true)},
    ui:{bindRankPicker:noop}, $:noop, D:{}, page:'game', shotTime:0,
    renderGame:noop, renderShot:noop, renderPage:noop, updateTplBadge:noop,
    toast:noop,push:shot=>results.push(!!shot),
  });
  const a=receive([]), b=receive([]);
  Ss.shotId=2; reads[1].resolve(true); await b;
  reads[0].resolve(false); await a;
  assert.deepEqual(failures,[]);
  events.recognized({shotId:1,text:'old'});
  assert.deepEqual(results,[]);
  events.recognized({shotId:2,text:'new'});
  assert.deepEqual(results,[true]);
  const c=receive([]);
  events.shot({cleared:true});
  reads[2].resolve(false); await c;
  assert.deepEqual(failures,[]);
});


test('比赛时间 OCR 不等待缓慢地图识别，超过 15 秒立即停止开局推荐',async()=>{
  const waiting=deferred();
  const t=fixture({cfg:{openOn:true},recognize:()=>waiting.promise});
  t.OW.mapocr.readClock=async()=>16;
  await t.shot({ally:OLD.ally,enemy:Array(5).fill('')});
  await until(()=>t.Ss.state.clock===16);
  assert.equal(t.OW.recommend.recList().ctx.opening,null);
  assert.equal(t.OW.recommend.recList().ctx.waitingForEnemy,true);
  waiting.resolve('CONTROL | ILIOS');
  await until(()=>t.OW.cfg.map==='ilios');
  assert.equal(t.OW.recommend.deskSummary(3).picks.length,0);
});

test('未选英雄的高亮行读取职责，不把这一局记成已玩某英雄；换截图清除旧职责',async()=>{
  const t=fixture({cfg:{openOn:true,mapAuto:false}});
  const expected=['tank','damage','damage','support','support'];
  t.OW.vision.boardRoles=()=>expected;
  const empty={ally:Array(5).fill(''),enemy:Array(5).fill('')};
  await t.shot(empty);
  assert.equal(t.OW.recommend.prePickRole(),'tank');
  assert.equal(t.OW.recommend.myHero(),'');
  assert.ok(t.OW.recommend.recList().rows.every(r=>r.h.role==='tank'));
  t.Ss.setRoleFilter('support');
  assert.equal(t.OW.recommend.prePickRole(),'support');
  t.OW.vision.boardRoles=()=>['','','','',''];
  await t.shot(empty);
  assert.equal(t.OW.recommend.prePickRole(),'');
  assert.equal(t.Ss.state.roleOverride,null);
  t.Ss.clearLineup();
  assert.equal(t.Ss.state.boardRoles.length,0);
});
