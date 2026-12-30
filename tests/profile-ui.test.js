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
 assert.match(html,/<a[^>]*id="btnFeedback"[^>]*href="https:\/\/github\.com\/MiraiQWQ\/OWPick\/issues"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
 assert.doesNotMatch(html,/feedback-config\.js|ui\.feedback\.mount|OWPICK_FEEDBACK_ENDPOINT/);
 assert.match(html,/id="profilePrefGrid"/);
 if(path==='index.html'){assert.match(html,/#poolModal \.box\.narrow > \*\{flex-shrink:0\}/);assert.match(html,/#poolList\{overflow:visible;min-height:0;flex:none\}/);}
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new vm.Script(m[1]));
});
