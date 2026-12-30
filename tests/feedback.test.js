'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const worker=import('../feedback/worker.mjs');
const base={category:'克制数据',message:'艾什与天使',version:'2.1.0',consent:true};
const game={mode:'5v5',rank:[3,5],map:'kings-row',ally:['ashe'],enemy:['mercy']};
function fakeEnv(allowed=true){
  const rows=[];
  return {rows, FEEDBACK_LIMITER:{limit:async()=>({success:allowed})},
    DB:{prepare:sql=>{assert.match(sql,/INSERT INTO feedback.*VALUES \(\?, \?, \?, \?, \?, \?\)/);
      return {bind:(...args)=>({run:async()=>{rows.push(args);return {success:true};}})};}}};
}
function req(body=base,options={}){
  return new Request('https://service.example/feedback',{method:'POST',headers:{Origin:'https://miraiqwq.github.io','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.10'},body:JSON.stringify(body),...options});
}
test('anonymous write-only submission only stores allowed fields',async()=>{
 const w=(await worker).default, env=fakeEnv();
 const r=await w.fetch(req({...base,context:game}),env);assert.equal(r.status,201);assert.equal((await r.json()).ok,true);
 assert.equal(env.rows.length,1);assert.equal(env.rows[0].length,6);assert.deepEqual(JSON.parse(env.rows[0][5]),game);
 assert(!JSON.stringify(env.rows).includes('192.0.2.10'));
 const r2=await w.fetch(req(base),env);assert.equal(r2.status,201);assert.equal(env.rows[1][5],null);
});
test('consent required, unknown context and identifier fields rejected, bounds enforced',async()=>{
 const w=(await worker).default, env=fakeEnv();
 for(const b of [{...base,consent:false},{...base,userId:'x'},{...base,context:{...game,screenshot:'data:'}},{...base,context:{...game,ally:['../file']}},{...base,context:{...game,rank:[0,9]}},{...base,message:'x'.repeat(2001)}]){
  assert.equal((await w.fetch(req(b),env)).status,422);
 }
 assert.equal((await w.fetch(req({...base,message:'x'.repeat(17000)}),env)).status,413);assert.equal(env.rows.length,0);
});
test('only allowed origins, no public reads, CORS and rate limits',async()=>{
 const w=(await worker).default, env=fakeEnv();
 assert.equal((await w.fetch(req(base,{headers:{Origin:'https://unknown.example','Content-Type':'application/json'}}),env)).status,403);
 const o={Origin:'owpick://app','Access-Control-Request-Method':'POST'};
 const preflight=new Request('https://service.example/feedback',{method:'OPTIONS',headers:o});
 let r=await w.fetch(preflight,env);assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),'owpick://app');
 assert.equal((await w.fetch(new Request('https://service.example/feedback',{headers:{Origin:'owpick://app'}}),env)).status,405);
 const denied=fakeEnv(false);assert.equal((await w.fetch(req(),denied)).status,429);assert.equal(denied.rows.length,0);
});
test('frontend opt-in context includes precisely whitelisted field set; no default endpoint',()=>{
 const win={OW:{}};vm.runInNewContext(fs.readFileSync('ui/feedback-config.js','utf8'),{window:win});
 vm.runInNewContext(fs.readFileSync('ui/feedback.js','utf8'),{window:win,URL});
 const f=win.OW.ui.feedback,D={H:{ashe:{},mercy:{}},rankRange:()=>[2,3],curMap:()=>({id:'route-66',name:'x'})};
 const ctx=f.context(D,{ally:[{hero:'ashe',username:'private',thumb:'data:'}],enemy:[{hero:'mercy'},{hero:'unrecognized'}]}, {slots:5,secret:'private'});
 const p=f.payload('Bug','example','v2.1.0',true,ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(p.context)),{mode:'5v5',rank:[2,3],map:'route-66',ally:['ashe'],enemy:['mercy']});
 assert.equal(f.payload('Bug','example','v2.1.0',false,ctx).context,undefined);
 assert.equal(f.endpoint(win.OWPICK_FEEDBACK_ENDPOINT),'');assert.equal(f.endpoint('http://example.com/feedback'),'');assert.equal(f.endpoint('https://example.com/feedback'),'https://example.com/feedback');
});
