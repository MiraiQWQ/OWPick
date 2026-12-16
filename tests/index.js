/* 兜底入口：`node --test tests/` 在新版 Node（本机 26）里会自己找 tests/ 下的 *.test.js；
   有的版本（比如 GitHub 上用的 Node 22）可能把 tests/ 整个目录当成一个文件去跑，这时 Node 会加载这个 index.js，
   这里再把所有 *.test.js 引进来，两种情况都能跑全。（index.js 不符合 *.test.js 的命名，新版 Node 不会重复跑它） */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
for(const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort()) require(path.join(__dirname, f));
