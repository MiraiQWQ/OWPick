/* 测试用的加载器：在 node 里模拟一个“浏览器页面”，把 core/ 下的普通脚本按顺序读进来跑。
   core/ 不是 ES module，全部挂在 window.OW 上，所以这里用 node:vm 建一个单独的上下文，
   里面 window = 上下文自己，再给一个内存版 localStorage、一个够用的假 document。
   推荐只需要 util → data → history → recommend；vision / mapocr / session 要画布和截图，不加载，
   recommend 要的阵容（OW.session.state）由 setLineup() 塞一个假的。
   每次 load() 都是全新的上下文：配置、记录、数据互不影响。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const DATA_FILES = ['data.js', 'guides.js', 'perks.js', 'comps.js', 'duos.js'];   // 和 index.html 里的顺序一样
const CORE = ['util', 'data', 'review', 'history', 'practice', 'recommend'];

/** 内存版 localStorage（只做 core 用到的 getItem / setItem / removeItem） */
function memStorage(init){
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    clear: () => m.clear(),
    get length(){ return m.size; },
  };
}
/** 假元素：core 只在函数里 createElement（画布、script 标签），推荐算法用不到，给个不报错的就行 */
const fakeEl = () => ({style:{}, width:0, height:0, getContext: () => null, appendChild(){}, setAttribute(){}, addEventListener(){}});

/** 新建上下文，按顺序跑脚本。
   opts.data    要加载的数据文件（默认不加载，算法测试用自己的假数据）；传 true = 全部真实数据文件
   opts.core    要加载的 core 模块（默认 util / data / history / recommend）
   opts.cfg     预先写进 localStorage owpick.cfg 的配置（util 启动时读它）
   opts.globals 加载前先挂到 window 上的东西（比如 OWPICK_DUOS：data.js 加载时就把它存下来了，之后再换没用）
   返回 {win, OW, run, setLineup} */
function load(opts = {}){
  const store = {};
  if(opts.cfg) store['owpick.cfg'] = JSON.stringify(opts.cfg);
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, AbortController,
    localStorage: memStorage(store),
    document: {currentScript: null, createElement: fakeEl, head: fakeEl(), body: fakeEl(), querySelector: () => null},
    fetch: () => Promise.reject(new Error('测试里不联网')),
    Image: function(){},
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext('globalThis.window = globalThis;', ctx);
  Object.assign(sandbox, opts.globals || {});
  const run = file => vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, {filename: file});
  const data = opts.data === true ? DATA_FILES : (opts.data || []);
  data.forEach(run);
  (opts.core || CORE).forEach(m => run('core/' + m + '.js'));
  const OW = sandbox.OW;
  /** 摆阵容：ally / enemy 是英雄 id 数组（'' = 空格），不够 n 格的补空；me = 我方第几格是自己（-1 = 不知道） */
  function setLineup({ally = [], enemy = [], me = -1, n = OW.cfg.slots} = {}){
    const slots = ids => Array.from({length: n}, (_, i) => ({hero: ids[i] || ''}));
    const state = {ally: slots(ally), enemy: slots(enemy), me, meManual: false};
    OW.session = {state, needsCheck: () => false, checkCount: () => 0};
    return state;
  }
  if(OW) setLineup({ally: [], enemy: []});
  return {win: sandbox, OW, run, setLineup};
}

/** 上下文里造出来的对象原型和测试这边不是同一个（不同 realm），deepStrictEqual 会判不等，比较前先转成普通 JSON */
const plain = x => JSON.parse(JSON.stringify(x));

/** 读真实的数据文件（不跑 core），返回 window 上的 OWPICK_* */
function loadDataFiles(){
  return load({data: true, core: []}).win;
}

module.exports = {ROOT, DATA_FILES, load, loadDataFiles, plain};
