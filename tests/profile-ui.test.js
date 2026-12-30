'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
for(const path of ['index.html','desktop/app.html'])test(path+' profile and quick toolbar share rank state and unique controls',()=>{
 const html=fs.readFileSync(path,'utf8');
 for(const id of ['modeSeg','rankBox','profileRankBox','profilePrefGrid','btnMap','btnFeedback'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 assert.match(html,/<div class="game-toolbar [^"]+"[^>]*>.*id="modeSeg".*id="rankBox".*id="btnMap"/);
 assert.match(html,/for\(const id of \['rankBox','profileRankBox'\]\) ui\.bindRankPicker/);
 assert.match(html,/\['rankBox','profileRankBox'\]\) \$\('#'\+id\)\.innerHTML = ui\.rankPickerHtml\(\)/);
 assert.match(html,/ui\.feedback\.mount\(/);
 assert.match(html,/id="profilePrefGrid"/);
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new vm.Script(m[1]));
});
