/* OWPick 共用核心 · 截图认地图
   截图右上角写着“模式 | 地图名  时间：x:xx”（国服：“运载目标 | 皇家赛道”；英文：“PUSH | ESPERANÇA”）。
   把那一条裁出来、放大、转成白底黑字，交给 Tesseract.js 认字，再和地图名单（中文 + 英文）做模糊匹配。
   Tesseract.js 第一次用时从 CDN 下载（程序 + 中英文字库，几 MB），浏览器会缓存，之后一两秒就出结果 */
'use strict';
(function(){
const OW = window.OW;
const {cfg, toastMore, loadScript, newCanvas} = OW.util;
const D = OW.data;

const OCR_JS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let ocrWorker = null, mapSeq = 0;
function getOcr(){
  if(!ocrWorker) ocrWorker = (async()=>{
    if(!window.Tesseract) await loadScript(OCR_JS);
    const w = await Tesseract.createWorker(['chi_sim', 'eng'], 1);
    await w.setParameters({tessedit_pageseg_mode: '7', preserve_interword_spaces: '1'}); // 7 = 整张图当成一行字
    return w;
  })().catch(e=>{ ocrWorker = null; throw e; });
  return ocrWorker;
}
/** 裁出右上角那一行字：白 / 浅灰的字变黑，深色背景变白，放大到字高约 40 像素。
    亮度门槛按这一条自己的明暗定（背景中位数和最亮处之间偏下一点），画面变暗的截图（死亡回放、切屏）也能认。
    字在哪一行每张截图略有不同（直播画面缩放、超宽屏），所以先在右上角一大块里找字最多的那几行，再只裁这几行：
    固定裁一条的话，字偏低时下半截被切掉（“KING'S ROW”被认成“KING'S POW”） */
function mapStrip(img, scale=1800, frac=0.45, findRow=true){
  const W = img.width, Hh = img.height;
  if(findRow === 'tight') return mapStripFixed(img, scale, frac, 0.030, 0.057);
  if(!findRow) return mapStripFixed(img, scale, frac);
  const x0 = Math.round(W*0.40), x1 = Math.round(W*0.995), y0 = Math.round(Hh*0.005), y1 = Math.round(Hh*0.095);
  const k = Math.max(1, scale/Hh), w = Math.round((x1-x0)*k), h = Math.round((y1-y0)*k);
  const big = newCanvas(w, h), bg = big.getContext('2d', {willReadFrequently:true});
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(img, x0, y0, x1-x0, y1-y0, 0, 0, w, h);
  const all = bg.getImageData(0, 0, w, h).data, N = w*h;
  const v = new Uint8Array(N);
  for(let i=0;i<N;i++) v[i] = Math.min(all[i*4], all[i*4+1], all[i*4+2]); // 字是白 / 灰的（三个通道都亮）；橙色的时间数字蓝通道暗，会被去掉
  const thOf = (a, b) => { // 第 a～b 行的亮度门槛
    const hist = new Uint32Array(256), n = (b-a)*w; for(let i=a*w;i<b*w;i++) hist[v[i]]++;
    const at = q => { let s = 0; for(let x=0;x<256;x++){ s += hist[x]; if(s >= n*q) return x; } return 255; };
    const lo = at(0.5), hi = at(0.995); return Math.max(lo + 12, lo + (hi-lo)*frac);
  };
  // 每行有多少“字”像素：只数中间偏左那段（模式和地图名在这；最右边是时间、段位图标、直播时钟）
  const th0 = thOf(0, h), ca = Math.round(w*(0.45-0.40)/0.595), cb = Math.round(w*(0.84-0.40)/0.595), prof = new Float32Array(h);
  for(let y=0;y<h;y++){ let s = 0; for(let x=ca;x<cb;x++) if(v[y*w+x] > th0) s++; prof[y] = s; }
  let top = 0, my = 0; for(let y=0;y<h;y++) if(prof[y] > top){ top = prof[y]; my = y; }
  let a = my, b = my;
  while(a > 0 && prof[a-1] > top*0.12) a--;
  while(b < h-1 && prof[b+1] > top*0.12) b++;
  const band = b - a + 1, pad = Math.round(band*0.35);
  let ya, yb;
  if(top < 4 || band < 6*k || band > h*0.6) return mapStripFixed(img, scale, frac); // 找不到像样的一行：退回固定位置
  ya = Math.max(0, a - pad); yb = Math.min(h, b + 1 + pad);
  const c = newCanvas(w, yb-ya), g = c.getContext('2d');
  const d = g.createImageData(w, yb-ya), p = d.data, th = thOf(ya, yb);
  for(let y=ya, i=0; y<yb; y++) for(let x=0;x<w;x++, i++){ const bl = v[y*w+x] > th ? 0 : 255; p[i*4] = p[i*4+1] = p[i*4+2] = bl; p[i*4+3] = 255; }
  g.putImageData(d, 0, 0);
  return c;
}
/** 固定位置：宽 40%～99.5%、高 1.8%～6.6% 那一条（大多数截图字就在这）；'tight' 只取 3%～5.7%，躲开上下的直播弹幕 */
function mapStripFixed(img, scale, frac, ya=0.018, yb=0.066){
  const W = img.width, Hh = img.height;
  const x0 = Math.round(W*0.40), x1 = Math.round(W*0.995), y0 = Math.round(Hh*ya), y1 = Math.round(Hh*yb);
  const k = Math.max(1, scale/Hh), w = Math.round((x1-x0)*k), h = Math.round((y1-y0)*k);
  const c = newCanvas(w, h), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, x0, y0, x1-x0, y1-y0, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), p = d.data, n = w*h;
  const v = new Uint8Array(n);
  for(let i=0;i<n;i++) v[i] = Math.min(p[i*4], p[i*4+1], p[i*4+2]);
  const hist = new Uint32Array(256); for(let i=0;i<n;i++) hist[v[i]]++;
  const at = q => { let s = 0; for(let x=0;x<256;x++){ s += hist[x]; if(s >= n*q) return x; } return 255; };
  const lo = at(0.5), hi = at(0.995), th = Math.max(lo + 12, lo + (hi-lo)*frac);
  for(let i=0;i<n;i++){ const b = v[i] > th ? 0 : 255; p[i*4] = p[i*4+1] = p[i*4+2] = b; p[i*4+3] = 255; }
  g.putImageData(d, 0, 0);
  return c;
}
/** 右上角的模式名（国服 / 英文），用来在地图名认得不清时缩小范围 */
const MODE_WORDS = {control:['占领要点','CONTROL'], escort:['运载目标','ESCORT','PAYLOAD'], hybrid:['攻击护送','HYBRID'],
  push:['机动推进','PUSH'], flashpoint:['闪点作战','FLASHPOINT'], clash:['交锋','CLASH']};
/** 统一写法：去掉重音（Paraíso → PARAISO）、空格和标点，只留字母、数字、汉字 */
const mapKey = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^0-9A-Z一-鿿]/g, '');
/** pat 出现在 txt 里最少要改几个字（近似子串匹配，txt 前后多出来的字不算） */
function fuzzyIn(pat, txt){
  let prev = new Array(txt.length+1).fill(0);
  for(let i=1;i<=pat.length;i++){
    const cur = [i];
    for(let j=1;j<=txt.length;j++) cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (pat[i-1]===txt[j-1] ? 0 : 1));
    prev = cur;
  }
  return Math.min(...prev);
}
/** 认出来的字 → 地图（对不上返回 null）。
    先只看“|”后面的部分（认不出“|”就看整行），避免模式名误配；
    还对不上，就用认出的模式缩小到这个模式的图，每个名字多容一个错字（比如“釜山”被认成“登山”） */
function matchMapText(text){
  const flat = String(text||'').replace(/\s+/g, ' ').replace(/[一-鿿]?止运载目标|护送运载目标|(STOP|ESCORT) THE PAYLOAD/gi, ' '); // 左边的任务提示（阻止 / 护送运载目标，“阻”常被认成“限”），不是模式名
  const raw = flat.split(/时间|TIME|시간/i)[0]; // 时间数字不参与
  const bar = raw.search(/[|｜丨\[!]/); // “|”偶尔被认成“!”
  const whole = mapKey(raw);
  const mode = Object.keys(MODE_WORDS).find(k=>MODE_WORDS[k].some(w=>fuzzyIn(w, whole) <= (w.length >= 4 ? 1 : 0)));
  // 得像右上角那一栏才认：认出模式名或“时间 / TIME”才看整行；只有“|”时只看“|”后面；什么都没有就不认。
  // 复活倒计时、段位范围画面右上角没有地图栏，只有击杀信息里的玩家名，比如“DORODORO”会被近似配成多拉多（DORADO）
  const anchored = !!mode || raw.length < flat.length;
  if(!anchored && bar < 0) return null;
  const parts = (bar >= 0 ? (anchored ? [raw.slice(bar+1), raw] : [raw.slice(bar+1)]) : [raw]).map(mapKey).filter(Boolean);
  if(!parts.length) return null;
  const allowOf = key => /[一-鿿]/.test(key) ? (key.length <= 2 ? 0 : key.length <= 5 ? 1 : 2) : Math.floor(key.length/4); // 中文名短，容错更严
  const pick = (t, maps, extra) => {
    let best = null, tie = false;
    for(const m of maps) for(const name of [m.cn, m.en]){
      const key = mapKey(name); if(!key) continue;
      const d = fuzzyIn(key, t);
      if(d > allowOf(key) + extra || d >= key.length) continue;
      const s = d/key.length - key.length*0.001; // 错得少的优先，一样时长名字优先（新渣客城 胜过 渣客镇 之类）
      if(!best || s < best.s - 1e-9){ best = {m, s}; tie = false; }
      else if(Math.abs(s - best.s) < 1e-9 && m !== best.m) tie = true;
    }
    return best && !tie ? best.m : null;
  };
  for(const t of parts){ const m = pick(t, D.mapList(), 0); if(m) return m; }
  if(!mode) return null;
  const same = D.mapList().filter(m=>m.mode === mode && !m.stadium);
  for(const t of parts){ const m = pick(t, same, 1); if(m) return m; }
  return null;
}
/** 认地图依次试这几种裁法，认出来就停（每次约 0.1 秒）：[放大到多高, 亮度门槛, 是否先找字所在的行]。
   先用固定位置（大多数截图一次就认出）；不行再换放大倍数 / 门槛（个别字在某个大小下容易认错，比如“釜”）；
   再不行才找字所在的行（字偏低、被切掉一截时管用，但段位范围的大字、直播聊天叠在上面时会找错行，所以放后面） */
const MAP_TRIES = [[1800, 0.45, false], [1800, 0.45, true], [2400, 0.45, false], [1800, 0.55, false], [1800, 0.55, true], [1800, 0.45, 'tight'], [1800, 0.55, 'tight']];
/** 识别截图里的地图；认出来且和现在选的不一样就换上。force = 手动打开开关时，认不出也提示一声 */
async function detectMap(img, force=false){
  if(!cfg.mapAuto || !D.mapList().length) return;
  const seq = ++mapSeq;
  if(!window.Tesseract && !force) toastMore('第一次认地图要下载文字识别组件，稍等');
  let m = null;
  try{
    const ocr = await getOcr();
    for(const args of MAP_TRIES){
      const text = (await ocr.recognize(mapStrip(img, ...args))).data.text;
      if(seq !== mapSeq) return; // 期间又来了新截图，以新的为准
      m = matchMapText(text);
      console.debug('地图识别', JSON.stringify(text), '→', m && m.id);
      if(m) break;
    }
  }catch(e){ console.warn('地图识别失败', e); if(seq === mapSeq) toastMore('文字识别组件没下载下来，地图请手动选'); return; }
  if(!m){ if(force) toastMore('截图右上角没认出地图，请手动选'); return; }
  if(m.id === cfg.map) return;
  D.setMap(m.id);
  toastMore('认出地图：' + m.cn);
}

OW.mapocr = {OCR_JS, getOcr, mapStrip, mapStripFixed, MODE_WORDS, mapKey, fuzzyIn, matchMapText, MAP_TRIES, detectMap};
})();
