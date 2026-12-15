/* OWPick 共用界面 · 选英雄弹层、选地图弹层（中文 / 英文 / 拼音 / 首字母搜索）。
   弹层自己建在 body 里，页面不用写 HTML */
'use strict';
(function(){
const OW = window.OW;
const {esc, cfg, ROLE_CN, ROLE_ORDER} = OW.util;
const D = OW.data, H = D.H, Ss = OW.session;
const ui = OW.ui = OW.ui || {};
const TEAM_CN = {ally:'我方', enemy:'敌方'};

const norm = s => String(s||'').toLowerCase().replace(/[\s.:·'’\-]/g, '');
/* 英雄名用到的汉字 → 拼音（多音字按英雄名读法），用于拼音 / 首字母搜索 */
const PY = Object.fromEntries(('伊yi 拉la 锐rui 半ban 藏zang 卡ka 西xi 迪di 卢lu 奥ao 哈ha 德de 逊xun 回hui 声sheng 埃ai 姆mu 雷lei '+
  '堡bao 垒lei 士shi 兵bing 天tian 使shi 丽li 莎sha 安an 娜na 燃ran 巴ba 蒂di 斯si 特te 布bu 吉ji 塔ta 弗fu 蕾lei 娅ya '+
  '托tuo 比bi 昂ang 玛ma 刹sha 探tan 奇qi 斩zhan 仇chou 无wu 漾yang 末mo 日ri 铁tie 拳quan 朱zhu 诺nuo 查zha 莉li '+
  '死si 怨yuan 神shen 毛mao 加jia 法fa 老lao 之zhi 鹰ying 渣zha 客ke 女nv 王wang 温wen 顿dun 源yuan 氏shi 狂kuang 鼠shu '+
  '猎lie 空kong 瑞rui 稀xi 生sheng 命ming 梭suo 破po 坏huai 球qiu 禅chan 雅ya 秩zhi 序xu 光guang 索suo 杰jie 恩en 美mei '+
  '艾ai 什shi 莫mo 莱lai 因yin 血xue 律lv 格ge 路lu 霸ba 金jin 驭yu 雾wu 子zi 飞fei 猫mao 骇hai 灾zai 黑hei 影ying 百bai 合he'+
  /* 地图名用到的字 */
  '  南nan 极ji 岛dao 暴bao 雪xue 世shi 界jie 釜fu 山shan 皇huang 家jia 赛sai 道dao 斗dou 兽shou 场chang 多duo 兴xing 瓦wa 尔er 佩pei 兰lan '+
  '萨sa 那na 好hao 坞wu 利li 镇zhen 国guo 大da 漓li 江jiang 中zhong 城cheng 尼ni 泊bo 新xin 后hou 街jie 努nu 绿lv 洲zhou 帕pa 苏su 里li '+
  '阿a 号hao 公gong 鲁lu 纳na 塞sai 彼bi 摩mo 亚ya 香xiang 寺si 院yuan 监jian 测ce 站zhan 直zhi 罗luo 陀tuo '+
  '高gao 架jia 车che 火huo 霓ni 虹hong 枢shu 纽niu 克ke 广guang 红hong 杉shan 水shui 坝ba 药yao 桶tong 矿kuang 井jing 泰tai 晤wu 区qu 五wu 行xing 学xue 维wei 竞jing 技ji')
  .split(' ').filter(Boolean).map(s=>[s[0], s.slice(1)]));
/* 拼音只从某个字的开头算起：ha 能搜到 哈德逊，但不会因为 zha/sha 误中 */
const pyMatch = (cn, q) => { const a = [...String(cn||'')].map(c=>PY[c]||norm(c)).filter(Boolean);
  return a.some((_,i)=>a.slice(i).join('').startsWith(q) || a.slice(i).map(p=>p[0]).join('').startsWith(q)); };
const heroMatch = (h, q) => !q || [h.cn, h.en, h.id].some(s=>norm(s).includes(q)) || pyMatch(h.cn, q);

function makePop(cls, label, ph, clearText){
  const el = document.createElement('div');
  el.className = 'ow-pop ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label);
  el.innerHTML = `<div class="row"><span class="step"></span><input type="text" placeholder="${esc(ph)}" autocomplete="off"><button type="button" class="clr">${esc(clearText)}</button></div><div class="plist"></div>`;
  document.body.appendChild(el);
  return {el, title: el.querySelector('.step'), q: el.querySelector('input'), list: el.querySelector('.plist'), clear: el.querySelector('.clr')};
}
/** 弹层贴着 anchor 放：下面放得下就放下面，否则放上面；都放不下就放空间大的一侧并压缩高度 */
function place(el, anchor, center){
  el.style.maxHeight = '';
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  const x = center ? Math.min(Math.max(8, r.left + r.width/2 - w/2), innerWidth - w - 8) : Math.max(8, Math.min(r.left, innerWidth - w - 8));
  const below = innerHeight - r.bottom - 14, above = r.top - 14;
  const down = below >= h || (above < h && below >= above);
  const room = down ? below : above;
  if(room < h) el.style.maxHeight = Math.max(160, room) + 'px';
  const hh = Math.min(h, Math.max(160, room));
  el.style.left = x+'px'; el.style.top = (down ? r.bottom + 6 : Math.max(8, r.top - hh - 6))+'px';
}

/* ---------- 选英雄 ---------- */
let HP = null;
const picker = {open:false, team:null, idx:0, first:null, anchorSel:null};
function heroPop(){
  if(HP) return HP;
  HP = makePop('heroes', '选择英雄', '搜索：中文 / 英文名 / 拼音，回车选第一个', '清空');
  HP.q.addEventListener('input', renderPicker);
  HP.q.addEventListener('keydown', e=>{ if(e.key==='Enter' && picker.first){ e.preventDefault(); pickHero(picker.first); } });
  HP.list.addEventListener('click', e=>{ const b = e.target.closest('button[data-id]'); if(b) pickHero(b.dataset.id); });
  HP.clear.onclick = ()=>pickHero('');
  return HP;
}
/** 打开选英雄弹层；anchor = 点的那个按钮，nextOf(team, i) 返回下一个空格子的按钮（选完自动跳过去） */
function openPicker(team, i, anchor){
  const P = heroPop(); closeMapPicker();
  Object.assign(picker, {open:true, team, idx:i});
  P.title.textContent = `${TEAM_CN[team]} ${i+1}`;
  P.q.value = ''; renderPicker();
  P.el.classList.add('open');
  place(P.el, anchor, true);
  P.q.focus({preventScroll:true});
}
function closePicker(){ picker.open = false; if(HP) HP.el.classList.remove('open'); }
function togglePicker(team, i, anchor){
  if(picker.open && picker.team===team && picker.idx===i) closePicker();
  else openPicker(team, i, anchor);
}
function renderPicker(){
  const q = norm(HP.q.value), cur = Ss.state[picker.team][picker.idx].hero;
  const used = new Set(Ss.state[picker.team].map(s=>s.hero).filter(Boolean));
  let html = ''; picker.first = null;
  for(const role of ROLE_ORDER){
    const list = D.HEROES.filter(h=>h.role===role && heroMatch(h, q))
      .sort((a,b)=>a.cn.localeCompare(b.cn,'zh'));
    if(!list.length) continue;
    if(q && !picker.first) picker.first = list[0].id;
    html += `<div class="pgroup">${ROLE_CN[role]}</div><div class="pgrid">` + list.map(h=>{
      const cls = [h.role, h.id===cur?'cur':'', used.has(h.id)&&h.id!==cur?'used':'', h.id===picker.first?'first':''].filter(Boolean).join(' ');
      return `<button class="${cls}" data-id="${h.id}" title="${esc(h.en||h.cn)}">${esc(h.cn)}</button>`;
    }).join('') + '</div>';
  }
  HP.list.innerHTML = html || '<p class="muted small">没有匹配的英雄</p>';
}
function pickHero(id){
  const {team, idx} = picker;
  closePicker();
  Ss.setHero(team, idx, id);   // 发 lineup 事件，页面会重画格子
  // 选完自动跳到同队下一个空格子，连续手动选人更快
  if(!id) return;
  const next = Ss.state[team].findIndex((x,k)=>k>idx && !x.hero);
  const btn = next >= 0 && ui.slotButton && ui.slotButton(team, next);
  if(btn) openPicker(team, next, btn);
}

/* ---------- 选地图 ---------- */
let MP = null;
const mapPicker = {open:false, first:null, anchor:null};
function mapPop(){
  if(MP) return MP;
  MP = makePop('maps', '选择地图', '搜索：中文 / 英文 / 拼音，回车选第一个', '不选');
  MP.title.textContent = '选地图';
  MP.q.addEventListener('input', renderMapPicker);
  MP.q.addEventListener('keydown', e=>{ if(e.key==='Enter' && mapPicker.first){ e.preventDefault(); pickMap(mapPicker.first); } });
  MP.list.addEventListener('click', e=>{ const b = e.target.closest('button[data-map]'); if(b) pickMap(b.dataset.map); });
  MP.clear.onclick = ()=>pickMap('');
  return MP;
}
function openMapPicker(anchor){
  const P = mapPop(); closePicker();
  mapPicker.open = true; mapPicker.anchor = anchor; P.q.value = ''; renderMapPicker();
  P.el.classList.add('open');
  place(P.el, anchor, false);
  P.q.focus({preventScroll:true});
}
function closeMapPicker(){ mapPicker.open = false; if(MP) MP.el.classList.remove('open'); }
function toggleMapPicker(anchor){ if(mapPicker.open) closeMapPicker(); else openMapPicker(anchor); }
function renderMapPicker(){
  const q = norm(MP.q.value), groups = {};
  mapPicker.first = null;
  for(const m of D.mapList()){
    if(q && ![m.cn, m.en, m.id].some(s=>norm(s).includes(q)) && !pyMatch(m.cn, q)) continue;
    const g = m.stadium ? 'stadium' : m.mode;
    (groups[g] = groups[g] || []).push(m);
    if(q && !mapPicker.first) mapPicker.first = m.id;
  }
  MP.list.innerHTML = Object.entries(groups).map(([mode, ms])=>`<div class="pgroup">${D.MODE_CN[mode]||mode||'其它'}</div><div class="pgrid">`
    + ms.map(m=>`<button data-map="${m.id}" class="${[m.id===cfg.map?'cur':'', m.id===mapPicker.first?'first':''].join(' ')}" title="${esc(m.en)}">${esc(m.cn)}</button>`).join('') + '</div>').join('')
    || '<p class="muted small">没有匹配的地图</p>';
}
function pickMap(id){ closeMapPicker(); D.setMap(id); }

// 点弹层外面就关掉
document.addEventListener('pointerdown', e=>{
  if(picker.open && !e.target.closest('.ow-pop.heroes') && !e.target.closest('.pick')) closePicker();
  if(mapPicker.open && !e.target.closest('.ow-pop.maps') && !(mapPicker.anchor && mapPicker.anchor.contains(e.target))) closeMapPicker();
});
OW.on('recognizing', closePicker);

ui.picker = {open:openPicker, close:closePicker, toggle:togglePicker, get isOpen(){ return picker.open; }, state:picker};
ui.mapPicker = {open:openMapPicker, close:closeMapPicker, toggle:toggleMapPicker, get isOpen(){ return mapPicker.open; }};
ui.norm = norm; ui.pyMatch = pyMatch; ui.heroMatch = heroMatch;
})();
