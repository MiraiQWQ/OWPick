/* OWPick 共用核心 · 头像识别
   找头像位置（findSlots）、头像特征与匹配（matchBox / isSure / deadGuess，_dead / _unknown 伪英雄）、
   内置模板 tpl/（loadBuiltin）和用户自己学的模板（localStorage owpick.templates）、认“我”那一行（detectMe）。
   数值门槛和算法和 tools/train.py、tools/slots.py 一致，改动要几边一起改 */
'use strict';
(function(){
const OW = window.OW;
const {store, fetchT, cfg, emit, toast, loadImg, newCanvas, BASE} = OW.util;

const TS = 48, FS = 24;         // 缩略图尺寸 / 特征尺寸
const TH_HI = 0.88, TH_LO = 0.72; // 置信度阈值：≥ TH_HI 直接算有把握，< TH_LO 不填
/* 有把握的第二种情况：相似度 ≥ TH_MID，而且比第二像的英雄高出 LEAD 以上（tools/train.py 同一规则）。
   对抗测试：把正确英雄的模板全部拿掉、逼它认错，1358 次里错的那个最高 0.826（一张很像弗蕾娅的探奇者），其余都不到 0.81，所以 TH_MID 取 0.83 */
const TH_MID = 0.83, LEAD = 0.10;
/* 阵亡头像（白色骷髅或复活倒计时圈）：中间被挡住，只用圆圈外面的四个角（灰度）猜是谁。
   测试 50 个阵亡头像猜对 46 个，但四个角区分度不够、不能算有把握：
   上一张截图这一格是同一个英雄才算有把握，否则填上猜的、请用户确认。
   模板包里 hero 为 _dead 的模板是各种阵亡头像：它比最像的真英雄还高出 DEAD_MARGIN，就判为阵亡 */
const DEAD = '_dead', DEAD_MARGIN = 0.06, DEAD_GUESS_MIN = 0.6;
/* 还没露面的敌人在记分板上是一个带“?”的人形剪影。模板包里 hero 为 _unknown 的模板专收这种头像：
   它比最像的真英雄还像、而且本身相似度够高（UNKNOWN_MIN，和 tools/train.py 一致），就留空、标“未知”，
   也不会被学成模板（不然“?”会被记成某个英雄） */
const UNKNOWN = '_unknown', UNKNOWN_MIN = 0.85;
const isPseudo = h => h === DEAD || h === UNKNOWN;
let templates = [];             // 用户自己学的模板 {hero, url, feat, v}，存在浏览器本地
/* 学模板时头像框怎么定位的版本。没有 v 的是旧版网页（手动框位置 / 早期自动定位）学的，
   框可能偏一点：不自动删，只在设置里提示、让用户自己决定要不要清掉 */
const LOC_VER = 2;
let builtin = [];               // 网站内置模板 {hero, feat}（tpl/atlas.webp），每次从网站读，不占本地存储
let builtinState = 'idle';      // idle / loading / ready / failed
let builtinReady = null;        // 加载中的 Promise
let tplCache = null;            // 识别用的扁平特征矩阵，模板变了就清空
const fcv = document.createElement('canvas'); fcv.width = fcv.height = FS;
const fctx = fcv.getContext('2d', {willReadFrequently:true});
const tmp = document.createElement('canvas'); tmp.width = tmp.height = TS;
/** 当前截图（session 里那张） */
const curSrc = () => OW.session && OW.session.src;

function feature(canvas){
  fctx.imageSmoothingQuality = 'high';
  fctx.clearRect(0,0,FS,FS); fctx.drawImage(canvas, 0,0,canvas.width,canvas.height, 0,0,FS,FS);
  const d = fctx.getImageData(0,0,FS,FS).data, v = new Float32Array(FS*FS*3);
  let m = 0;
  for(let i=0,j=0;i<d.length;i+=4){ v[j++]=d[i]; v[j++]=d[i+1]; v[j++]=d[i+2]; }
  for(let i=0;i<v.length;i++) m+=v[i]; m/=v.length;
  let n = 0; for(let i=0;i<v.length;i++){ v[i]-=m; n+=v[i]*v[i]; }
  n = Math.sqrt(n)||1; for(let i=0;i<v.length;i++) v[i]/=n;
  return v;
}
/** 头像四个角（圆圈外面）的灰度特征，用来猜阵亡头像是谁。直接从 feature() 的结果算：
   灰度是 RGB 的线性组合，再去均值、归一化，和从原图算一样 */
const CORNER = (()=>{ const c = (FS-1)/2, a = []; for(let y=0;y<FS;y++) for(let x=0;x<FS;x++) if(Math.hypot(x-c, y-c) > FS*0.42) a.push(y*FS+x); return Int32Array.from(a); })();
function cornerFeat(f){
  const n = CORNER.length, g = new Float32Array(n);
  let m = 0;
  for(let i=0;i<n;i++){ const p = CORNER[i]*3; g[i] = 0.299*f[p] + 0.587*f[p+1] + 0.114*f[p+2]; m += g[i]; }
  m /= n; let s = 0;
  for(let i=0;i<n;i++){ g[i] -= m; s += g[i]*g[i]; }
  s = Math.sqrt(s) || 1; for(let i=0;i<n;i++) g[i] /= s;
  return g;
}
/** 没有阵亡模板时的后备判断：中间大片白（骷髅）+ 外圈很暗。认不出倒计时圈，偶尔把死神当成阵亡 */
function isSkull(canvas){
  fctx.clearRect(0,0,FS,FS); fctx.drawImage(canvas, 0,0,canvas.width,canvas.height, 0,0,FS,FS);
  const d = fctx.getImageData(0,0,FS,FS).data, c = (FS-1)/2;
  let white=0, nc=0, bright=0, no=0;
  for(let y=0;y<FS;y++) for(let x=0;x<FS;x++){
    const k=(y*FS+x)*4, r=Math.hypot(x-c,y-c), mx=Math.max(d[k],d[k+1],d[k+2]), mn=Math.min(d[k],d[k+1],d[k+2]);
    if(r < FS*0.22){ nc++; if(mn>150 && mx-mn<60) white++; }
    else if(r > FS*0.35){ no++; bright += (d[k]+d[k+1]+d[k+2])/3; }
  }
  return white/nc >= 0.25 && bright/no < 80; // 中间大片白（骷髅）+ 外圈很暗
}
function dot(a, b){ let s=0; for(let i=0;i<a.length;i++) s+=a[i]*b[i]; return s; }
function cropThumb(box, dx=0, dy=0, target, img=curSrc()){
  const c = target || newCanvas(TS), ctx = c.getContext('2d', {willReadFrequently:true});
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0,0,TS,TS);
  ctx.drawImage(img, box[0]+dx, box[1]+dy, box[2]-box[0], box[3]-box[1], 0,0,TS,TS);
  return c;
}
/** 按校准结果算出每个格子的像素框 */
function boxesFor(team, rects, n, W, Hh){
  const a = rects[team+'First'], b = rects[team+'Last'], out = [];
  for(let i=0;i<n;i++){
    const t = n>1 ? i/(n-1) : 0;
    const f = a.map((v,k)=>v+(b[k]-v)*t);
    out.push([Math.round(f[0]*W), Math.round(f[1]*Hh), Math.round(f[2]*W), Math.round(f[3]*Hh)]);
  }
  return out;
}
/* 自动找头像（和 tools/slots.py 同一套算法，改动要两边一起改）：
   1) 记分板每一行最左边有一条很鲜艳的职业色条（我方蓝/绿、敌方红/黄/紫…），先找到这条色条所在的列；
   2) 上下两队的范围看色条右边那一大片统计栏（击杀、伤害那些数字的底色也是队伍色），它又宽又长，
      直播摄像头、广告、大骷髅一般只挡住左边一部分；统计栏看不出来时，退回看色条本身；
   3) 每队 5 人还是 6 人：每行色条正中间有一个白色职业图标，行数猜对时“图标在行中间”最明显；
   4) 按色条本身的颜色找出它的右边缘，头像就紧贴在右边缘之后、边长约等于行高。
   每张截图都重新找，不受分辨率、记分板位置和大小、超宽屏的影响。找不到时返回 null */
function runsOf(on){
  const out = []; let cur = -1;
  for(let i=0;i<=on.length;i++){
    const v = i < on.length && on[i];
    if(v && cur < 0) cur = i; else if(!v && cur >= 0){ out.push([cur, i]); cur = -1; }
  }
  return out;
}
function median(v){
  const s = Float64Array.from(v).sort(), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2;
}
const runLen = r => r[1]-r[0];
const mean = (a, i, j) => { let s = 0; for(let k=i;k<j;k++) s += a[k]; return s/(j-i); };
/** 色条的纵向分布 → [我方 [y0,y1], 敌方 [y0,y1]]，每块 n 行；不像记分板就返回 null */
function teamBlocks(prof, H, n){
  const g = Math.trunc(H*0.035), raw = runsOf(prof), merged = [];
  for(const r of raw){
    const last = merged[merged.length-1];
    if(last && r[0]-last[1] <= g) last[1] = r[1]; else merged.push([r[0], r[1]]); // 色条中间的白色职业图标会断开，补上
  }
  const big = merged.filter(r=>runLen(r) > H*0.08).sort((a,b)=>runLen(b)-runLen(a));
  let A, E = big[0];
  if(E && E[0] > H*0.4 && runLen(E)/n/H > 0.03 && runLen(E)/n/H < 0.12 && (big.length < 2 || runLen(big[1]) < 0.8*runLen(E))){
    // 摄像头 / 弹幕挡住了大半我方色条：从我方第一行露出来的色条顶端开始，取和敌方一样的高度
    const tops = raw.filter(r=>r[0] > H*0.08 && r[0]+runLen(E) <= E[0] && runLen(r) > H*0.012).map(r=>r[0]);
    if(!tops.length) return null;
    A = [tops[0], tops[0]+runLen(E)];
  }else{
    if(big.length < 2) return null;
    [A, E] = big.slice(0,2).sort((a,b)=>a[0]-b[0]);
    E = [E[0], E[0]+runLen(A)]; // 两队行高一样；敌方那块可能往下多连了一点
  }
  const rh = runLen(A)/n/H;
  return rh > 0.03 && rh < 0.12 ? [A, E] : null;
}
/** 统计栏的纵向分布 → [我方, 敌方]：每一横行取饱和度中位数，两队范围内高，表头（浅灰）、VS 间隔、背后的游戏画面低 */
function panelBlocks(d, W, x0, x1, H){
  const w = x1-x0, xa = x1 + 3*w, xb = Math.min(W, x1 + 15*w);
  if(xb - xa < 2*w) return null;
  const on = [], hist = new Uint32Array(256), cnt = xb-xa;
  for(let y=0; y<H; y++){
    hist.fill(0);
    for(let x=xa, o=(y*W+xa)*4; x<xb; x++, o+=4){ const r=d[o], g=d[o+1], b=d[o+2]; hist[Math.max(r,g,b)-Math.min(r,g,b)]++; }
    // 中位数（个数为偶数时取中间两个的平均）
    const lo = (cnt-1) >> 1, hi = cnt >> 1; let acc = 0, a = -1, b = -1;
    for(let v=0; v<256; v++){ acc += hist[v]; if(a < 0 && acc > lo) a = v; if(acc > hi){ b = v; break; } }
    on.push((a+b)/2 > 50);
  }
  const merged = [];
  for(const r of runsOf(on)){ // 补上很短的断口（高亮行、大字）；两队之间的 VS 间隔宽得多
    const last = merged[merged.length-1];
    if(last && r[0]-last[1] <= H*0.03) last[1] = r[1]; else merged.push([r[0], r[1]]);
  }
  const rs = merged.filter(r=>runLen(r) > H*0.08).sort((a,b)=>runLen(b)-runLen(a));
  if(rs.length < 2) return null;
  const [A, E] = rs.slice(0,2).sort((a,b)=>a[0]-b[0]);
  return Math.min(runLen(A), runLen(E)) < 0.93*Math.max(runLen(A), runLen(E)) ? null : [A, E];
}
/** 每队 n 行合不合适：行数对时，色条在每行正中是白色职业图标、上下边缘是纯色。取看得清的那一队 */
function iconScore(white, W, H, edge, A, E, n){
  let best = -1;
  for(const [y0, y1] of [A, E]){
    const h = (y1-y0)/n, xa = Math.max(0, Math.trunc(edge - 0.4*h)), xb = Math.max(1, Math.trunc(edge - 0.05*h));
    const w = new Float64Array(H);
    for(let y=0; y<H; y++){ let s = 0; for(let x=xa; x<xb; x++) s += white[y*W+x]; w[y] = s/(xb-xa); }
    const sc = [];
    for(let i=0;i<n;i++){
      const r0 = y0 + i*h, c0 = Math.trunc(r0+0.35*h), c1 = Math.trunc(r0+0.65*h);
      const e = [[Math.trunc(r0+0.08*h), Math.trunc(r0+0.2*h)], [Math.trunc(r0+0.8*h), Math.trunc(r0+0.92*h)]];
      let es = 0, en = 0; for(const [p,q] of e) for(let y=p; y<Math.min(q,H); y++){ es += w[y]; en++; }
      const cn = Math.min(c1,H) - c0;
      if(cn > 0 && en > 0) sc.push(mean(w, c0, Math.min(c1,H)) - es/en);
    }
    if(sc.length) best = Math.max(best, median(sc));
  }
  return best;
}
/** 色条右边缘 = 头像左边缘。按颜色找：同一队每行的色条都是同一种纯色，而头像左边的火焰光效每行不同
   （没光效的行是暗的）。在跨行颜色最一致的那些列里，取最多列共有的颜色当色条色；
   再在每一行找这种颜色连成的最长一段（跨过中间的白色职业图标），它的右端就是边缘，所有行取中位数 */
function stripEdge(d, W, x0, x1, A, E, n){
  const px = (x, y, k) => d[(y*W + x)*4 + k], edges = [];
  for(const [y0, y1] of [A, E]){
    const h = (y1-y0)/n, xa = Math.max(0, Math.floor(x0 - 0.5*h)), xb = Math.min(W, Math.floor(x1 + 0.5*h));
    const rowY = i => [Math.floor(y0 + i*h + h*0.1), Math.floor(y0 + (i+1)*h - h*0.1)];
    // rm[i][c] = 第 i 行、第 c 列的中位颜色
    const rm = Array.from({length:n}, (_,i)=>{
      const [ya, yb] = rowY(i);
      return Array.from({length:x1-x0}, (_,c)=>[0,1,2].map(k=>{ const v = []; for(let y=ya;y<yb;y++) v.push(px(x0+c, y, k)); return median(v); }));
    });
    const cm = Array.from({length:x1-x0}, (_,c)=>[0,1,2].map(k=>median(rm.map(r=>r[c][k]))));
    const dist = (p, q) => Math.max(Math.abs(p[0]-q[0]), Math.abs(p[1]-q[1]), Math.abs(p[2]-q[2]));
    const cons = cm.map((m,c)=>rm.filter(r=>dist(r[c], m) < 30).length), top = Math.max(...cons);
    const best = cm.filter((_,c)=>cons[c] === top);
    const close = best.map(p=>best.filter(q=>dist(p, q) < 30).length);
    const ref = best[close.indexOf(Math.max(...close))];
    for(let i=0;i<n;i++){
      const [ya, yb] = rowY(i), same = [];
      if(yb <= ya || xb <= xa) continue;
      for(let x=xa; x<xb; x++){
        let m = 0;
        for(let y=ya; y<yb; y++){ const o = (y*W + x)*4; if(Math.max(Math.abs(d[o]-ref[0]), Math.abs(d[o+1]-ref[1]), Math.abs(d[o+2]-ref[2])) < 40) m++; }
        same.push(m/(yb-ya) > 0.4);
      }
      const rs = [];
      for(const r of runsOf(same)){
        const last = rs[rs.length-1];
        if(last && r[0]-last[1] <= 0.2*h) last[1] = r[1]; else rs.push([r[0], r[1]]);
      }
      if(rs.length){ let b = rs[0]; for(const r of rs) if(runLen(r) > runLen(b)) b = r; edges.push(xa + b[1]); }
    }
  }
  return edges.length ? Math.trunc(median(edges)) : x1;
}
/** n = 每队人数（5 / 6）；不传就从截图判断，判断不出时用 prefer。
   “鲜艳”先按严格标准找，队伍色偏暗（紫色、截图偏暗或发灰）时放宽一档再找。
   返回 {n, score, panel, strip, ally:[框], enemy:[框]}，框是截图像素坐标 [x0, y0, x1, y1] */
function findSlots(img, n, prefer=5, pad=0.04){
  const W = img.width, H = img.height;
  const d = img.getContext('2d', {willReadFrequently:true}).getImageData(0,0,W,H).data;
  for(const [sat, bright] of [[90, 120], [60, 85]]){
    const r = findWith(d, W, H, n, prefer, pad, sat, bright);
    if(r) return r;
  }
  return null;
}
function findWith(d, W, H, n, prefer, pad, sat, bright){
  const strong = new Uint8Array(W*H), white = new Uint8Array(W*H);
  for(let i=0,j=0; j<W*H; i+=4, j++){
    const r=d[i], g=d[i+1], b=d[i+2], mx=Math.max(r,g,b), mn=Math.min(r,g,b);
    strong[j] = (mx-mn > sat && mx > bright) ? 1 : 0;
    white[j] = (mn > 170 && mx-mn < 70) ? 1 : 0;
  }
  // 每一列有多少鲜艳像素：色条那几列最密
  const col = new Float64Array(W), yl = Math.trunc(H*0.08), yh = Math.trunc(H*0.95);
  for(let y=yl; y<yh; y++){ const o = y*W; for(let x=0; x<W; x++) col[x] += strong[o+x]; }
  col.fill(0, 0, Math.trunc(W*0.01)); col.fill(0, Math.trunc(W*0.5));
  let rs = runsOf(Array.from(col, v=>v > 0.22*H)).filter(r=>r[1]-r[0] >= W*0.004);
  // 头像左边的火焰/光效只有色条一半左右的密度，可能单独成一段或粘在色条左边：跳过 / 剪掉
  let top = 0; for(let x=0;x<W;x++) if(col[x] > top) top = col[x];
  rs = rs.filter(r=>{ for(let x=r[0]; x<r[1]; x++) if(col[x] > 0.6*top) return true; return false; });
  if(!rs.length) return null;
  let [x0, x1] = rs[0];
  const run0 = x0;
  while(col[x0] < 0.6*top) x0++;
  const panel = panelBlocks(d, W, run0, x1, H);
  const profOf = (xa, xb) => Array.from({length:H}, (_,y)=>{ let s = 0; const o = y*W; for(let x=xa; x<xb; x++) s += strong[o+x]; return s/(xb-xa) > 0.5; });
  let best = null;
  for(const k of (n ? [n] : [5, 6])){
    let blocks = panel;
    if(!blocks){
      // 后备：看色条本身的纵向分布（先用整段鲜艳列，再只用色条自己靠右的部分，避开光效和头像）
      blocks = teamBlocks(profOf(x0, x1), H, k);
      if(!blocks) continue;
      const edge = stripEdge(d, W, run0, x1, blocks[0], blocks[1], k);
      const h = runLen(blocks[0])/k, xa = Math.trunc(edge - 0.3*h), xb = Math.trunc(edge - 0.05*h);
      if(xa >= run0 && xb > xa){ const b2 = teamBlocks(profOf(xa, xb), H, k); if(b2) blocks = b2; }
    }
    const rh = runLen(blocks[0])/k/H;
    if(!(rh > 0.03 && rh < 0.12)) continue;
    const edge = stripEdge(d, W, run0, x1, blocks[0], blocks[1], k);
    const sc = iconScore(white, W, H, edge, blocks[0], blocks[1], k) + (k === prefer ? 0.15 : 0);
    if(!best || sc > best.sc) best = {sc, k, blocks, edge};
  }
  if(!best) return null;
  const out = {n: best.k, score: Math.round((best.sc - (best.k === prefer ? 0.15 : 0))*1000)/1000, panel: !!panel, strip: [x0, best.edge]};
  for(const [team, [y0, y1]] of [['ally', best.blocks[0]], ['enemy', best.blocks[1]]]){
    const h = (y1-y0)/best.k, side = h*(1-2*pad), left = best.edge + h*0.02;
    out[team] = Array.from({length:best.k}, (_,i)=>[left, y0+i*h+h*pad, left+side, y0+i*h+h*pad+side].map(Math.round));
  }
  return out;
}
/** 记分板上自己那一行：头像右边的统计栏是更亮的队伍色（112 张测试截图里，这一行都比第二亮的行亮 25% 以上）。
   每行取统计栏底色亮度（RGB 最大值的中位数，白色数字占比小、不影响），最亮的一行明显比第二亮的亮就是自己；看不出来返回 -1 */
const ME_RATIO = 1.15;
function detectMe(boxes, img=curSrc()){
  if(!img || !boxes || boxes.length < 2) return -1;
  const ctx = img.getContext('2d', {willReadFrequently:true}), W = img.width;
  const v = boxes.map(b=>{
    const h = b[3]-b[1], xa = Math.round(b[2] + 2.5*h), xb = Math.min(W, Math.round(b[2] + 12*h));
    const ya = Math.round(b[1] + 0.1*h), yb = Math.round(b[3] - 0.1*h);
    if(xb - xa < 2*h || yb <= ya || xa < 0 || ya < 0) return 0;
    const d = ctx.getImageData(xa, ya, xb-xa, yb-ya).data, hist = new Uint32Array(256);
    let n = 0;
    for(let i=0; i<d.length; i+=8){ hist[Math.max(d[i], d[i+1], d[i+2])]++; n++; } // 隔一个像素取一个，够用了
    for(let k=0, acc=0; k<256; k++){ acc += hist[k]; if(2*acc >= n) return k; }
    return 255;
  });
  const order = v.map((_,i)=>i).sort((a,b)=>v[b]-v[a]);
  return v[order[0]] >= 40 && v[order[0]] >= ME_RATIO*v[order[1]] ? order[0] : -1;
}

/** 白色职责图标（盾牌、三枚弹药、十字），与英雄头像无关。
   只在可信记分板的职责色条读取，不根据行号猜职责。空图标、模糊、冲突返回空。
   用多种几何轮廓匹配，兼容缩放和抗锯齿；不依赖队伍颜色。 */
const ROLE_MASKS = [
  ['tank',(x,y)=>y<.55 || Math.abs(x-.5)<.5*(1-(y-.55)/.46)],
  ['tank',(x,y)=>y<.48 ? Math.abs(x-.5)<.5-.10*(1-y/.48) : Math.abs(x-.5)<.5*(1-(y-.48)/.54)],
  ['support',(x,y)=>Math.abs(x-.5)<.20 || Math.abs(y-.5)<.20],
  ['support',(x,y)=>Math.abs(x-.5)<.25 || Math.abs(y-.5)<.25],
  ['damage',(x,y)=>{const a=x*3%1;return a>.09 && a<.91 && (y<.75 || y>.86);}],
  ['damage',(x,y)=>{const a=x*3%1;return a>.14 && a<.86 && (y<.78 || y>.86);}],
  // 小尺寸/视频压缩会让底部弹药分隔线消失，只剩三根竖条。
  ['damage',(x,y)=>{const a=x*3%1;return a>.16 && a<.84;}],
];
function roleGlyph(data,w,h,rowHeight){
  if(!data || w<4 || h<4) return '';
  const on=new Uint8Array(w*h); let x0=w,y0=h,x1=-1,y1=-1,n=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=(y*w+x)*4, a=Math.min(data[i],data[i+1],data[i+2]), b=Math.max(data[i],data[i+1],data[i+2]);
    if(a<170 || b-a>55) continue;
    on[y*w+x]=1; n++; x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  const bw=x1-x0+1,bh=y1-y0+1;
  // 图标应居中且尺寸与行高相称，不能是相邻头像白块或整栏高亮。
  if(n<10 || bw<.11*rowHeight || bh<.11*rowHeight || bw>.49*rowHeight || bh>.49*rowHeight ||
    bw/bh<.62 || bw/bh>1.55 || x0<1 || y0<1 || x1>=w-1 || y1>=h-1 ||
    Math.abs((y0+y1)/2-h/2)>rowHeight*.11) return '';
  const scores={};
  for(const [role,shape] of ROLE_MASKS){
    let inter=0,union=0;
    for(let y=0;y<24;y++) for(let x=0;x<24;x++){
      const a=on[(y0+Math.min(bh-1,Math.floor((y+.5)*bh/24)))*w+x0+Math.min(bw-1,Math.floor((x+.5)*bw/24))];
      const b=shape((x+.5)/24,(y+.5)/24);
      if(a||b)union++; if(a&&b)inter++;
    }
    scores[role]=Math.max(scores[role]||0,inter/union);
  }
  // 小图标（1080p 缩放或视频压缩）仍有稳定结构：弹药中段三条竖线、
  // 十字上下窄中间宽、盾上部宽且下端收窄。独立结构门槛比相似度更能排除混淆。
  const widthAt=(a,b)=>{
    let sum=0,cnt=0;
    for(let y=0;y<bh;y++) if((y+.5)/bh>=a && (y+.5)/bh<b){
      for(let x=0;x<bw;x++) sum+=on[(y+y0)*w+x+x0];cnt+=bw;
    }
    return cnt?sum/cnt:0;
  };
  const top=widthAt(.12,.32), mid=widthAt(.38,.63), bottom=widthAt(.72,.9);
  const cols=Array.from({length:bw},(_,x)=>{
    let count=0,total=0;
    for(let y=0;y<bh;y++)if((y+.5)/bh>=.15 && (y+.5)/bh<=.75){total++;count+=on[(y+y0)*w+x+x0];}
    return total>0 && count/total>=.4;
  });
  const strokes=runsOf(cols);
  if(strokes.length===3){
    const widths=strokes.map(r=>r[1]-r[0]), gaps=[strokes[1][0]-strokes[0][1],strokes[2][0]-strokes[1][1]];
    if(Math.max(...widths)<=2.5*Math.min(...widths) && Math.max(...gaps)<=2.5*Math.min(...gaps)
      && mid>=.35 && mid<=.9 && scores.damage>=.46) return 'damage';
  }
  if(mid>=.65 && top<=.60 && bottom<=.60 && mid-top>=.20 && mid-bottom>=.20 && scores.support>=.63) return 'support';
  if(top>=.66 && mid>=.66 && bottom<=.76 && top-bottom>=.15 && widthAt(.88,1)<=.55 && scores.tank>=.70) return 'tank';
  return '';
}
function boardRoles(loc,img=curSrc()){
  if(!img || !loc || !loc.panel || loc.n!==5 || !loc.ally || !loc.strip) return [];
  const g=img.getContext('2d',{willReadFrequently:true}), edge=loc.strip[1];
  return loc.ally.map(b=>{
    const row=(b[3]-b[1])/.92, cy=(b[1]+b[3])/2;
    const xa=Math.max(0,Math.floor(edge-row*.58)), xb=Math.min(img.width,Math.ceil(edge-row*.025));
    const ya=Math.max(0,Math.floor(cy-row*.33)), yb=Math.min(img.height,Math.ceil(cy+row*.33));
    if(xb<=xa || yb<=ya) return '';
    return roleGlyph(g.getImageData(xa,ya,xb-xa,yb-ya).data,xb-xa,yb-ya,row);
  });
}
/* ---------- 模板匹配 ---------- */
/** 识别时用的全部模板：自己学的 + 内置的（设置里可以关掉内置） */
const useBuiltin = () => cfg.builtin !== false;
const allTemplates = () => useBuiltin() ? templates.concat(builtin) : templates;
const tplCount = () => templates.length + (useBuiltin() ? builtin.length : 0);
/** 把所有模板特征排成一整块 Float32Array，逐个比对时内存连续，比逐个对象算快很多 */
function tplMatrix(){
  if(tplCache) return tplCache;
  const list = allTemplates(), L = FS*FS*3, heroes = [], idx = {};
  const m = new Float32Array(list.length*L), hi = new Int32Array(list.length);
  const CL = CORNER.length, real = list.filter(t=>!isPseudo(t.hero)), cm = new Float32Array(real.length*CL), chi = new Int32Array(real.length);
  list.forEach((t,i)=>{
    m.set(t.feat, i*L);
    if(!(t.hero in idx)){ idx[t.hero] = heroes.length; heroes.push(t.hero); }
    hi[i] = idx[t.hero];
  });
  real.forEach((t,i)=>{ cm.set(cornerFeat(t.feat), i*CL); chi[i] = idx[t.hero]; }); // 四个角：猜阵亡头像用
  return tplCache = {m, hi, heroes, n:list.length, own:templates.length, cm, chi, cn:real.length, dead: idx[DEAD] ?? -1, unknown: idx[UNKNOWN] ?? -1};
}
const clearCache = () => { tplCache = null; };
const near = document.createElement('canvas');
/** 认一个头像框：返回 {thumb, hero, score, second, dead, guess?, unknown?} */
function matchBox(box, img=curSrc()){
  const src = img;
  const thumb = cropThumb(box, 0, 0, undefined, src);
  const T = tplMatrix();
  if(T.dead < 0 && isSkull(thumb)) return {thumb, hero:'', score:null, dead:true};
  if(!T.n) return {thumb, hero:'', score:null, dead:false};
  // 在 ±15% 范围内平移搜索，容忍校准框画得不够准。
  // 先把头像周围一小块缩到 2 倍缩略图大小，平移都在这块小图上裁，4K 截图也不用反复缩放整张大图
  const step = Math.max(1, Math.round((box[2]-box[0])*0.05));
  const bw = box[2]-box[0], bh = box[3]-box[1], m = 3*step, k = Math.min(1, 2*TS/bw);
  near.width = Math.round((bw+2*m)*k); near.height = Math.round((bh+2*m)*k);
  const nctx = near.getContext('2d', {willReadFrequently:true}); nctx.imageSmoothingQuality = 'high';
  nctx.drawImage(src, box[0]-m, box[1]-m, bw+2*m, bh+2*m, 0,0, near.width, near.height);
  const tctx = tmp.getContext('2d', {willReadFrequently:true}); tctx.imageSmoothingQuality = 'high';
  const L = FS*FS*3, M = T.m, best = new Float32Array(T.heroes.length).fill(-9), own = new Uint8Array(T.heroes.length); // own：这个英雄的最高分来自用户自己的标注
  const bb = new Float32Array(T.heroes.length).fill(-9); // 只算内置模板的分数：用户标注和内置模型打架时用
  for(let oy=-3;oy<=3;oy++) for(let ox=-3;ox<=3;ox++){
    let c = thumb;
    if(ox||oy){ tctx.clearRect(0,0,TS,TS); tctx.drawImage(near, (m+ox*step)*k, (m+oy*step)*k, bw*k, bh*k, 0,0,TS,TS); c = tmp; }
    const q = feature(c);
    for(let i=0, o=0; i<T.n; i++, o+=L){
      let s = 0;
      for(let k=0; k<L; k++) s += q[k]*M[o+k];
      const h = T.hi[i]; if(s > best[h]){ best[h] = s; own[h] = i < T.own ? 1 : 0; }
      if(i >= T.own && s > bb[h]) bb[h] = s;
    }
  }
  let hero='', score=-1, second=-1;
  best.forEach((v,h)=>{ if(h===T.dead || h===T.unknown) return; if(v>score){ second=score; score=v; hero=T.heroes[h]; } else if(v>second) second=v; });
  if(T.dead >= 0 && best[T.dead] > score + DEAD_MARGIN) return {thumb, hero:'', score:null, dead:true, guess: deadGuess(thumb, T)};
  if(T.unknown >= 0 && best[T.unknown] > score && best[T.unknown] >= UNKNOWN_MIN) return {thumb, hero:'', score:null, dead:false, unknown:true};
  const mine = !!hero && !!own[T.heroes.indexOf(hero)];
  // 靠用户标注认出来的，但内置模型很有把握是另一个英雄：多半是以前点错了，不标绿，请用户确认
  let conflict = '';
  if(mine){
    let bh = -1, b1 = -1, b2 = -1;
    bb.forEach((v,h)=>{ if(h===T.dead || h===T.unknown) return; if(v > b1){ b2 = b1; b1 = v; bh = h; } else if(v > b2) b2 = v; });
    if(bh >= 0 && T.heroes[bh] !== hero && isSure({score:b1, second:b2})) conflict = T.heroes[bh];
  }
  return {thumb, hero, score: hero ? score : null, second, dead:false, mine, conflict};
}
/** 阵亡头像猜是谁：只比四个角，返回最像的英雄（不够像返回空） */
function deadGuess(thumb, T){
  if(!T.cn) return '';
  const q = cornerFeat(feature(thumb)), CL = CORNER.length, best = new Float32Array(T.heroes.length).fill(-9);
  for(let i=0, o=0; i<T.cn; i++, o+=CL){
    let s = 0; for(let k=0;k<CL;k++) s += q[k]*T.cm[o+k];
    const h = T.chi[i]; if(s > best[h]) best[h] = s;
  }
  let h = -1; best.forEach((v,k)=>{ if(h < 0 || v > best[h]) h = k; });
  return h >= 0 && best[h] >= DEAD_GUESS_MIN ? T.heroes[h] : '';
}
/** 有把握：相似度很高，或者够高而且明显比第二像的英雄高 */
const isSure = r => !r.dead && !r.conflict && r.score != null && (r.score >= TH_HI || (r.score >= TH_MID && r.score - r.second >= LEAD));

/* ---------- 模板（边用边学） ---------- */
async function loadTemplates(list){
  const out = [];
  for(const t of list){
    if(typeof t.url !== 'string' || !t.url.startsWith('data:image/')) continue; // 只收图片数据，别的不进页面
    try{ const img = await loadImg(t.url); const c = newCanvas(TS); c.getContext('2d').drawImage(img,0,0,TS,TS); out.push({hero:t.hero, url:t.url, v:t.v, at:t.at, feat:feature(c)}); }catch{}
  }
  return out;
}
/** 启动时读用户自己学的模板（localStorage owpick.templates） */
async function initTemplates(){
  templates = await loadTemplates(store.get('owpick.templates', []));
  tplCache = null; emit('tpl');
  return templates;
}
/** 内置模板：一张 24×24 小图拼成的图集 + 英雄索引。页面先显示，空闲时再在后台加载 */
function loadBuiltin(){
  if(builtinReady) return builtinReady;
  builtinState = 'loading'; emit('tpl');
  builtinReady = (async ()=>{
    try{
      const info = await fetchT(BASE + 'tpl/index.json', {cache:'no-cache'}).then(r=>{ if(!r.ok) throw 0; return r.json(); });
      const img = await loadImg(BASE + 'tpl/atlas.webp?v=' + info.version);
      const S = info.size, c = newCanvas(S), ctx = c.getContext('2d', {willReadFrequently:true}), out = [];
      info.heroes.forEach((hero,i)=>{
        ctx.clearRect(0,0,S,S);
        ctx.drawImage(img, (i%info.cols)*S, Math.floor(i/info.cols)*S, S, S, 0,0,S,S);
        out.push({hero, feat:feature(c)});
      });
      builtin = out; builtinState = 'ready'; purgeUnknown();
    }catch{ builtin = []; builtinState = 'failed'; }
    tplCache = null; emit('tpl');
  })();
  return builtinReady;
}
function saveTemplates(){
  tplCache = null;
  const ok = store.set('owpick.templates', templates.map(t=>({hero:t.hero, url:t.url, v:t.v, at:t.at})));
  if(!ok) toast('浏览器存储空间不够，模板没能保存，建议先导出备份');
  emit('tpl');
  return ok;
}
/** 和内置的“?”头像很像：这种头像不该存成英雄模板 */
const looksUnknown = feat => builtin.some(t=>t.hero===UNKNOWN && dot(t.feat, feat) > 0.9);
/** 以前没有“?”模板时，用户可能把“?”头像记成了某个英雄（比如莫伊拉），内置模板加载后清掉这些 */
function purgeUnknown(){
  const keep = templates.filter(t=>isPseudo(t.hero) || !looksUnknown(t.feat));
  if(keep.length < templates.length){ templates = keep; saveTemplates(); }
}
function learn(hero, thumb){
  if(!hero || !thumb) return false;
  const feat = feature(thumb);
  const same = templates.filter(t=>t.hero===hero);
  if(same.some(t=>dot(t.feat, feat) > 0.97)) return false; // 已经有几乎一样的
  if(looksUnknown(feat)) return false; // “?”头像不当成任何英雄来学
  if(useBuiltin() && builtin.some(t=>t.hero===hero && dot(t.feat, feat) > 0.97)) return false; // 内置里已经有
  if(same.length >= 12) templates.splice(templates.indexOf(same[0]), 1);
  templates.push({hero, url:thumb.toDataURL('image/png'), feat, v:LOC_VER, at:Date.now()});
  return true;
}
/** 设置页 / 顶栏要显示的模板统计 */
function tplStats(){
  const real = list => new Set(list.map(t=>t.hero).filter(h=>!isPseudo(h))).size;
  return {heroes: real(allTemplates()), own: templates.length, ownHeroes: real(templates), old: templates.filter(t=>!t.v).length,
    builtin: builtin.length, builtinHeroes: real(builtin), builtinState, useBuiltin: useBuiltin()};
}
const builtinText = () => {
  const s = tplStats();
  return {loading:'加载中…', failed:'加载失败（离线或打开的是本地文件），只用自己学的模板。',
    ready:`${s.builtin} 个，覆盖 ${s.builtinHeroes} 名英雄，含阵亡头像判断。`, idle:''}[s.builtinState];
};
/* 导出 / 导入 / 清空 */
const exportJson = () => JSON.stringify({app:'OWPick', version:1, cfg:{slots:cfg.slots, rects:cfg.rects}, templates:templates.map(t=>({hero:t.hero,url:t.url,v:t.v,at:t.at}))});
/** 导入模板文件（已经 JSON.parse 过）：返回新加的个数；不是 OWPick 模板文件就抛错 */
async function importData(d){
  if(d.app!=='OWPick' || !Array.isArray(d.templates)) throw new Error('不是有效的 OWPick 模板文件');
  const have = new Set(templates.map(t=>t.url));
  const add = await loadTemplates(d.templates.filter(t=>t && t.hero && t.url && !have.has(t.url)));
  templates.push(...add); saveTemplates(); purgeUnknown();
  return add.length;
}
function wipeOld(){ const n = templates.filter(t=>!t.v).length; templates = templates.filter(t=>t.v); saveTemplates(); return n; }
function wipeAll(){ templates = []; saveTemplates(); }
/* ---------- 我的标注（管理页用） ---------- */
/** 删掉一个自己学的头像（按 url 找，界面重画后下标会变） */
function removeTemplate(url){ const i = templates.findIndex(t=>t.url===url); if(i < 0) return false; templates.splice(i, 1); saveTemplates(); return true; }
/** 删掉某个英雄的全部标注，返回删了几个 */
function removeHero(hero){ const n = templates.length; templates = templates.filter(t=>t.hero!==hero); saveTemplates(); return n - templates.length; }
/** 可能点错的标注：内置模型很有把握地认成了别的英雄（和识别时标绿的规则一样）。返回 {url: 内置认成的英雄} */
const doubtCache = new Map();
function doubtful(){
  const out = {};
  if(builtinState !== 'ready' || !builtin.length) return out;
  for(const t of templates){
    if(isPseudo(t.hero)) continue;
    const key = t.url + '|' + t.hero;
    if(!doubtCache.has(key)){
      const best = {};
      for(const b of builtin){ if(isPseudo(b.hero)) continue; const s = dot(t.feat, b.feat); if(!(s <= best[b.hero])) best[b.hero] = s; }
      const it = Object.entries(best).sort((a,b)=>b[1]-a[1]);
      const [h, s] = it[0] || ['', -1], s2 = it[1] ? it[1][1] : -1;
      doubtCache.set(key, h && h !== t.hero && isSure({score:s, second:s2}) ? h : '');
    }
    const h = doubtCache.get(key); if(h) out[t.url] = h;
  }
  return out;
}
function setBuiltin(on){ cfg.builtin = on; OW.util.saveCfg(); tplCache = null; emit('tpl'); return on ? loadBuiltin() : Promise.resolve(); }

OW.vision = {
  TS, FS, TH_HI, TH_LO, TH_MID, LEAD, DEAD, DEAD_MARGIN, DEAD_GUESS_MIN, UNKNOWN, UNKNOWN_MIN, LOC_VER, ME_RATIO, CORNER,
  isPseudo, feature, cornerFeat, isSkull, dot, cropThumb, boxesFor, runsOf, median, teamBlocks, panelBlocks, iconScore, stripEdge,
  findSlots, findWith, detectMe, roleGlyph, boardRoles, useBuiltin, allTemplates, tplCount, tplMatrix, clearCache, matchBox, deadGuess, isSure,
  loadTemplates, initTemplates, loadBuiltin, saveTemplates, looksUnknown, purgeUnknown, learn, tplStats, builtinText,
  exportJson, importData, wipeOld, wipeAll, setBuiltin, removeTemplate, removeHero, doubtful,
  get templates(){ return templates; }, set templates(v){ templates = v; tplCache = null; },
  get builtin(){ return builtin; }, get builtinState(){ return builtinState; },
};
})();
