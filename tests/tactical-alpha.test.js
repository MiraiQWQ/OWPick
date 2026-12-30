'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {cards,labels,threatLabels}=require('../core/capability/hero-capabilities');
const {assess,compare,rankCandidates}=require('../core/capability/team-capability-engine');
const issue=(r,k)=>r.issues.find(i=>i.key===k);
const eAir=['dva','pharah','echo','mercy','kiriko'];
const aAir=['winston','ashe','tracer','ana','lucio'];
const eDive=['winston','tracer','genji','ana','kiriko'];
const ePoke=['sigma','ashe','hanzo','baptiste','zenyatta'];
const aBrawl=['reinhardt','mei','reaper','moira','lucio'];
test('all 55 current heroes have a card, exact role/ID, valid taxonomy and no duplicates',()=>{
 const d=JSON.parse(fs.readFileSync(path.join(__dirname,'../data.json'),'utf8'));
 assert.equal(Object.keys(cards).length,55);
 for(const h of d.heroes){ const c=cards[h.id];assert.ok(c,h.id);assert.equal(c.role,h.role);assert.equal(c.cn,h.cn);
  for(const k of [...c.primary,...c.assist])assert.ok(labels[k],h.id+' '+k);
  for(const t of c.threats)assert.ok(threatLabels[t],h.id+' '+t);
  assert.equal(new Set([...c.primary,...c.assist]).size,c.primary.length+c.assist.length,h.id+' duplicate capability');
  assert.ok(c.note.length>10 && ['draft','provisional'].includes(c.status));
 }
});
test('Mercy is not direct air pressure; Jetpack Cat adds only auxiliary air pressure',()=>{
 const e=['sigma','ashe','hanzo','mercy','jetpack-cat'];
 assert.equal(issue(assess(aAir,e),'air'),undefined);
 assert.ok(!cards.mercy.threats.includes('air'));
 assert.ok(!cards['jetpack-cat'].threats.includes('air'));
 assert.ok(issue(assess(aAir,e),'airAssist'));
 assert.ok(cards['jetpack-cat'].assist.includes('antiAir'));
});
test('Ashe with supplemental Ana already answers dual flyers; a second long gun is not automatically required',()=>{
 const r=assess(aAir,eAir);
 assert.equal(issue(r,'air').state,'covered');
 assert.ok(issue(r,'air').primary.includes('艾什'));
 assert.ok(issue(r,'air').assist.includes('安娜'));
 const s=compare(aAir,eAir,2,'soldier-76');
 assert.ok(!s.improved.some(i=>i.key==='air'),'redundant anti-air must not be reported as new coverage');
});
test('short-range-only team identifies the air need and a reliable anti-air option improves it',()=>{
 const a=['reinhardt','mei','reaper','moira','lucio'];
 const before=assess(a,eAir);assert.equal(issue(before,'air').state,'gap');
 const c=compare(a,eAir,1,'ashe');
 assert.ok(c.improved.some(i=>i.key==='air'));
 assert.notEqual(c.kind,'avoid');
});
test('unknown ally means a missing role cannot be claimed as a known gap or automatic recommendation',()=>{
 const a=['winston','pharah','unknown','ana','lucio'];
 const r=assess(a,eAir);
 assert.ok(['partial','uncertain'].includes(issue(r,'air').state));
 const c=compare(a,eAir,1,'ashe');
 assert.notEqual(c.kind,'candidate');
 assert.equal(c.before.unknownAllies,1);
});
test('unknown enemy means confidence is reduced even when known air pressure is present',()=>{
 const a=['reinhardt','mei','reaper','moira','lucio'];
 const c=compare(a,['dva','pharah','unknown','mercy','kiriko'],1,'ashe');
 assert.notEqual(c.kind,'candidate');
 assert.equal(c.before.unknownEnemies,1);
});
test('beam bypasses shot intercept, not physical barrier',()=>{
 const a=['zarya','symmetra','reaper','moira','lucio'];
 const e=['sigma','genji','reaper','ana','lucio'];
 const r=assess(a,e);
 assert.ok(issue(r,'intercept').primary.includes('查莉娅'));
 assert.ok(!issue(r,'barrier').primary.includes('查莉娅'));
 assert.ok(issue(r,'barrier').assist.includes('秩序之光'));
});
test('removing only main healer introduces real risk despite utility gain',()=>{
 const a=['winston','ashe','tracer','ana','mercy'];
 const c=compare(a,eDive,3,'brigitte');
 assert.ok(c.lost.some(i=>i.key==='mainHeal'&&i.priority==='critical'));
 assert.ok(['tradeoff','avoid'].includes(c.kind));
});
test('Kiriko supplies cleanse; without her antiheal alternatives are conditional',()=>{
 const a=['reinhardt','mei','reaper','moira','kiriko'];
 const e=['junker-queen','cassidy','mei','ana','lucio'];
 assert.equal(issue(assess(a,e),'antiheal').state,'covered');
 const swap=compare(a,e,4,'lucio');
 assert.ok(swap.lost.some(x=>x.key==='antiheal'));
});
test('directional data can downgrade but cannot make a critical tactical loss a top candidate',()=>{
 const a=['winston','ashe','tracer','ana','mercy'];
 const rs=rankCandidates(a,eDive,3,{pool:['brigitte','kiriko'],statScore:{brigitte:500,kiriko:-500},evidence:{brigitte:{kind:'supported'},kiriko:{kind:'mixed'}}});
 assert.equal(rs.rows.length,2);
 assert.notEqual(rs.rows[0].candidate,'brigitte');
 assert.ok(rs.rows.find(x=>x.candidate==='brigitte').lost.some(x=>x.key==='mainHeal'));
 const c=compare(aBrawl,eAir,1,'ashe',{evidence:{ashe:{kind:'conflict'}}});
 assert.notEqual(c.kind,'candidate');
});
test('strict pool, role and already selected hero constraints',()=>{
 assert.equal(rankCandidates(aAir,eAir,1,{pool:[]}).status,'empty');
 assert.equal(compare(aAir,eAir,1,'ana').kind,'invalid');
 assert.equal(compare(aAir,eAir,1,'tracer').kind,'invalid');
 assert.equal(compare(aAir,eAir,1,'unmodeled').kind,'unknown');
 assert.equal(cards.sombra.role,'support');
});
test('provisional capabilities cannot establish certain coverage on their own',()=>{
 const a=['reinhardt','mei','sierra','moira','lucio'];
 const r=assess(a,eAir);
 assert.notEqual(issue(r,'air').state,'covered');
 assert.equal(r.scope,'provisional');
});
test('same team order does not change the set of demand states',()=>{
 const state=r=>Object.fromEntries(r.issues.map(i=>[i.key,i.state]));
 assert.deepEqual(state(assess(aAir,eAir)),state(assess([...aAir].reverse(),[...eAir].reverse())));
});
test('rank map and optional tactical data do not invent win probabilities',()=>{
 const r=assess(aBrawl,ePoke,{map:'long'});
 assert.equal(issue(r,'approach').priority,'critical');
 assert.match(r.mapNote,/实际点位/);
 assert.ok(!Object.hasOwn(r,'win'));
});
test('100 complete synthetic lineups maintain strict pool and role validity, no impossible swaps',()=>{
 const byRole=Object.fromEntries(['tank','damage','support'].map(r=>[r,Object.values(cards).filter(c=>c.role===r).map(c=>c.id)]));
 let seed=21030;
 const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 const draw=(ids,n)=>{let a=ids.slice(),out=[];while(n--)out.push(a.splice(rnd(a.length),1)[0]);return out;};
 for(let i=0;i<100;i++){
  const n=i<80?1:2,mode=n+4;
  const mk=()=>[...draw(byRole.tank,n),...draw(byRole.damage,2),...draw(byRole.support,2)];
  const a=mk(),e=mk(),slot=rnd(a.length),r=cards[a[slot]].role,pool=draw(byRole[r],5);
  const x=rankCandidates(a,e,slot,{mode,pool,map:['unknown','long','close','vertical'][rnd(4)]});
  for(const v of x.rows){
   assert.ok(pool.includes(v.candidate));assert.equal(cards[v.candidate].role,r);assert.ok(!a.includes(v.candidate));
   if(v.kind==='candidate')assert.equal(v.lost.length,0);
   assert.ok(v.text && Array.isArray(v.changed||[]));
  }
 }
});

test('long lanes block short-range counter picks even when they can theoretically break barriers',()=>{
 const a=['sigma','ashe','cassidy','ana','lucio'],e=['sigma','hanzo','widowmaker','mercy','baptiste'];
 for(const id of ['junkrat','symmetra']){
  const r=compare(a,e,1,id,{map:'long'});
  assert.ok(r.lost.some(x=>x.key==='shortAccess'&&x.priority==='critical'));
  assert.ok(['avoid','tradeoff'].includes(r.kind));
 }
 const r=compare(a,e,1,'soldier-76',{map:'long'});
 assert.ok(!r.lost.some(x=>x.key==='shortAccess'));
});
test('multiple alternate approaches can address a barrier without forcing a specialist swap',()=>{
 const a=['winston','ashe','tracer','ana','lucio'],e=['sigma','pharah','echo','mercy','kiriko'];
 const r=assess(a,e);assert.equal(issue(r,'barrier').state,'covered');assert.equal(issue(r,'barrier').alternativeCovered,true);
});

test('a hero reliant on interception has extra exposure to multiple beam threats, not all barrier tanks',()=>{
 const a=['dva','sojourn','tracer','kiriko','lucio'],e=['zarya','symmetra','mei','ana','lucio'];
 assert.ok(issue(assess(a,e,{map:'close'}),'interceptExposure'));
 const c=compare(a,e,0,'zarya',{map:'close'});assert.ok(c.improved.some(i=>i.key==='interceptExposure'));
 const b=['sigma','sojourn','tracer','kiriko','lucio'];assert.equal(issue(assess(b,e),'interceptExposure'),undefined);
});
test('one medium-range barrier tank alone is not a long-lane sniper formation',()=>{
 const a=['zarya','symmetra','reaper','moira','lucio'],e=['sigma','genji','reaper','ana','lucio'];
 assert.equal(issue(assess(a,e,{map:'close'}),'approach'),undefined);
});

test('user-reviewed support corrections: no stable group heal for Doctrine, no remote heal for Sombra',()=>{
 assert.ok(!cards.doctrine.primary.includes('closeHeal')&&!cards.doctrine.assist.includes('closeHeal'));
 assert.ok(cards.doctrine.primary.includes('burstHeal'));
 assert.ok(!cards.sombra.primary.includes('remoteHeal')&&!cards.sombra.assist.includes('remoteHeal'));
 const a=['winston','ashe','tracer','ana','jetpack-cat'];
 assert.ok(issue(assess(a,eAir),'air').assist.includes('飞天猫'));
 assert.ok(cards['jetpack-cat'].verified.includes('antiAir'));
});

test('diverse directions provide at most one hero per tactical objective instead of three similar picks',()=>{
 const {diverseDirections}=require('../core/capability/team-capability-engine');
 const row=(id,kind,keys,lost=[])=>({candidate:id,candidateName:id,kind,improved:keys.map(key=>({key,label:key,to:'covered',priority:'critical'})),lost:lost.map(key=>({key,label:key,priority:'critical'})),conditions:[]});
 const out=diverseDirections([row('ashe','candidate',['air']),row('soldier-76','candidate',['air']),row('cassidy','candidate',['peel']),row('genji','conditional',['highground']),row('reaper','tradeoff',['barrier'],['mainHeal'])]);
 assert.deepEqual(out.directions.map(d=>d.direction),['air','protection','engage']);assert.deepEqual(out.directions.map(d=>d.hero),['ashe','cassidy','genji']);
 assert.equal(out.directions[0].alternatives[0].hero,'soldier-76');assert.equal(out.tradeoffs.length,0);
});
test('do not force three directions where only one or zero are supported',()=>{
 const x=rankCandidates(aBrawl,eAir,1,{pool:['ashe','soldier-76','cassidy']});
 assert.ok(x.directions.length<=3);assert.equal(new Set(x.directions.map(d=>d.direction)).size,x.directions.length);
 const y=rankCandidates(aAir,eAir,1,{pool:['soldier-76']});
 assert.equal(y.decision,'hold');assert.equal(y.directions.length,0);
});

test('critical air need with non-critical rescue tradeoff still gets an explicit directional option',()=>{
 const a=['winston','reaper','genji','ana','lucio'],e=['dva','pharah','echo','mercy','kiriko'];
 const r=rankCandidates(a,e,1,{pool:['ashe','soldier-76','cassidy']});
 assert.equal(r.decision,'review');assert.equal(r.directions[0].direction,'air');assert.equal(r.directions[0].kind,'tradeoff');assert.ok(r.directions[0].costs.some(c=>c.includes('爆发救援')));
});

test('a recommendation that improves protection but leaves a critical air issue explicitly shows what remains',()=>{
 const a=['winston','reaper','genji','ana','mercy'],e=['dva','pharah','tracer','lucio','kiriko'];
 const r=rankCandidates(a,e,1,{pool:['cassidy','mei']});const d=r.directions.find(x=>x.direction==='protection');assert.ok(d);assert.ok(d.remaining.some(x=>x.label==='空中输出压力'));assert.notEqual(d.kind,'candidate');
});

test('one hero can solve two opponent-specific issues: Cassidy vs aerial output and Tracer dive',()=>{
 const a=['winston','reaper','genji','ana','mercy'],e=['dva','pharah','tracer','lucio','kiriko'];
 const r=rankCandidates(a,e,1,{pool:['cassidy','mei']});const d=r.directions.find(x=>x.hero==='cassidy');
 assert.ok(d);assert.ok(d.effects.some(x=>x.label==='空中输出压力'&&x.affected.includes('法老之鹰')));
 assert.ok(d.effects.some(x=>x.label==='后排保护'&&x.affected.includes('猎空')));assert.match(d.abilityNote,/位移限制/);
});

test('individual matchup explanation exposes advantages AND disadvantages of a single hero against all five enemies',()=>{
 const a=['winston','reaper','genji','ana','mercy'],e=['dva','pharah','tracer','lucio','kiriko'];
 const r=rankCandidates(a,e,1,{pool:['cassidy','mei']});const d=r.directions.find(x=>x.hero==='cassidy');
 assert.equal(d.matchups.length,5);
 const f=d.matchups.find(x=>x.id==='pharah'),tr=d.matchups.find(x=>x.id==='tracer'),dv=d.matchups.find(x=>x.id==='dva');
 assert.ok(f.marker.includes('up'));assert.ok(tr.marker.includes('up'));assert.ok(dv.marker.includes('down'));
 assert.ok(dv.negative.some(x=>x.includes('射弹拦截')));assert.ok(dv.potential.some(p=>p.direction==='up')); // both directions can coexist
 assert.ok(d.disadvantages.some(x=>x.enemy==='D.Va'));
});

test('sole main healer providing the only necessary supplemental air answer is marked capacity constrained',()=>{
 const a=['winston','ashe','tracer','ana','mercy'],e=['dva','pharah','echo','kiriko','lucio'];
 const r=assess(a,e);const air=issue(r,'air'),heal=issue(r,'mainHeal');
 assert.ok(air.capacityNotes?.some(x=>x.includes('安娜')));assert.ok(heal.capacityNotes?.some(x=>x.includes('安娜')));
});
test('changing away from the second primary dive angle is disclosed as a team tradeoff',()=>{
 const a=['winston','tracer','ashe','ana','lucio'],e=['dva','pharah','echo','mercy','kiriko'];
 const c=compare(a,e,1,'cassidy');assert.ok(c.conditions.some(x=>x.includes('协同突进')));assert.notEqual(c.kind,'candidate');
});

test('main and secondary matchup directions are not displayed with equal weight',()=>{
 const a=['winston','reaper','genji','ana','mercy'],e=['dva','pharah','tracer','lucio','kiriko'];
 const r=rankCandidates(a,e,1,{pool:['cassidy']});const m=r.directions[0].matchups.find(x=>x.id==='dva');assert.deepEqual(m.marker,['down']);assert.ok(m.potential.some(p=>p.direction==='up'));
 const re=compare(['dva','sojourn','tracer','kiriko','lucio'],['zarya','symmetra','mei','ana','lucio'],0,'reinhardt',{map:'close'});
 assert.equal(re.viability.status,'blocked');assert.ok(re.viability.risks.some(r=>r.enemies.includes('美')&&r.enemies.includes('秩序之光')));
});

test('zarya bubble is not treated as a physical barrier or high self-heal',()=>{
 const a=['dva','torbjorn','ashe','ana','lucio'],e=['zarya','soldier-76','symmetra','mizuki','zenyatta'];
 assert.equal(issue(assess(a,e),'barrier'),undefined);
 const c=compare(a,e,1,'bastion');
 const z=c.matchups.find(m=>m.id==='zarya');
 assert.ok(!z.marker.includes('up'),'bastion must not get barrier-break advantage against zarya bubble');
});

test('torbjorn turret/overload and orisa fortify prevent one-sided green markers',()=>{
 const {opponentView}=require('../core/capability/team-capability-engine');
 const tr=opponentView('tracer',['torbjorn'])[0];
 assert.ok(!tr.marker.includes('up'),'tracer should not get unconditional green marker vs torbjorn');
 const dv=opponentView('dva',['orisa'])[0];
 assert.ok(!dv.marker.includes('up'),'dva should not get unconditional green marker vs orisa fortify');
});

test('sustain tanks do not exploit no-antiheal on open vertical/long maps',()=>{
 const a=['doomfist','ashe','tracer','ana','lucio'],e=['ramattra','freja','sojourn','lifeweaver','doctrine'];
 const c=compare(a,e,0,'mauga',{map:'vertical'});
 assert.ok(!c.improved.some(x=>x.key==='exploit:sustain'),'mauga should not claim no-antiheal opportunity on vertical map');
});

test('remote main healers outrank close-range healers for aerial or spread teams',()=>{
 const a=['domina','cassidy','pharah','jetpack-cat','mizuki'],e=['ramattra','soldier-76','pharah','mercy','jetpack-cat'];
 const r=rankCandidates(a,e,4,{map:'vertical'});
 assert.notEqual(r.directions[0]?.hero,'moira');
 assert.ok(['kiriko','ana','juno','baptiste'].includes(r.directions[0]?.hero));
});

test('6v6 bubble-dive synergy loss is disclosed when swapping off Zarya',()=>{
 const a=['zarya','wrecking-ball','ashe','tracer','ana','lucio'],e=['sigma','dva','sojourn','genji','kiriko','baptiste'];
 const c=compare(a,e,0,'dva',{mode:6});
 assert.ok(c.lost.some(x=>x.key==='coordination:tank-bubble'));
});

test('brigitte is not falsely blocked as a frontline tank against dive teams',()=>{
 const {evaluateViability}=require('../core/capability/viability');
 const v=evaluateViability('brigitte',['winston','ashe','tracer','ana','brigitte'],['wrecking-ball','tracer','genji','sombra','lucio'],{map:'close'});
 assert.notEqual(v.status,'blocked');
});

test('winston vs dva and dive tanks vs bastion do not produce false one-sided green markers',()=>{
 const {opponentView}=require('../core/capability/team-capability-engine');
 assert.ok(!opponentView('winston',['dva'])[0].marker.includes('up'));
 assert.ok(!opponentView('wrecking-ball',['bastion'])[0].marker.includes('up'));
 assert.ok(!opponentView('sigma',['bastion'])[0].marker.includes('down'));
});

test('same-direction alternatives stay within the same tactical archetype',()=>{
 const a=['reinhardt','genji','reaper','ana','lucio'],e=['reinhardt','symmetra','torbjorn','moira','lucio'];
 const r=rankCandidates(a,e,1,{map:'long'});
 const ph=r.directions.find(d=>d.hero==='pharah');
 if(ph)assert.ok(ph.alternatives.every(x=>x.hero==='echo'));
});

test('hold decisions always provide non-empty holdReasons and expose critical team risks',()=>{
 const r=rankCandidates(['winston','sigma','ashe','tracer','sombra','lucio'],['dva','ramattra','widowmaker','genji','ana','brigitte'],0,{mode:6,map:'long'});
 assert.ok(r.current.holdReasons.length>0);
 assert.ok(r.current.currentRisk.some(x=>x.includes('持续治疗能力')));
});

test('general weapon and frontline mechanics cover classic OW matchups without hero hardcoding',()=>{
 const {opponentView}=require('../core/capability/team-capability-engine');
 assert.ok(opponentView('ramattra',['reinhardt'])[0].marker.includes('up'));
 assert.ok(opponentView('ramattra',['dva'])[0].marker.includes('up'));
 assert.ok(opponentView('reaper',['winston'])[0].marker.includes('up'));
 assert.ok(opponentView('moira',['genji'])[0].marker.includes('up'));
 assert.ok(!opponentView('moira',['dva'])[0].marker.includes('up'));
 assert.ok(opponentView('mei',['dva'])[0].marker.includes('up'));
 assert.ok(opponentView('orisa',['reinhardt'])[0].marker.includes('up'));
 assert.ok(opponentView('zarya',['sigma'],null,{map:'close'})[0].marker.includes('up'));
 assert.ok(!opponentView('zarya',['sigma'],null,{map:'long'})[0].marker.includes('up'));
});

test('short-range ground tanks do not falsely claim long-lane approach coverage or lock into hold',()=>{
 const a=['junker-queen','domina','vendetta','symmetra','brigitte','sombra'];
 const e=['dmon','winston','sojourn','genji','illari','jetpack-cat'];
 const r=rankCandidates(a,e,0,{mode:6,map:'long'});
 assert.notEqual(r.decision,'hold');
 assert.ok(!r.current.holdReasons.some(s=>s.includes('接近远程枪线')||s.includes('短射程接近长枪线的风险')));
 assert.ok(r.directions.length>0);
});

test('Kiriko does not falsely trigger frontline stacked-contact risk against dive comps',()=>{
 const {evaluateViability}=require('../core/capability/viability');
 const v=evaluateViability('kiriko',['winston','cassidy','echo','ana','kiriko'],['doomfist','vendetta','venture','ana','jetpack-cat'],{map:'vertical'});
 assert.ok(!v.risks.some(x=>x.key==='stacked-contact'));
});

test('non-hold decisions never show contradictory hold fallback wording and anti-rush uses its own title',()=>{
 const r=rankCandidates(['ramattra','sojourn','hanzo','ana','doctrine'],['dva','freja','pharah','mercy','juno'],2,{map:'close'});
 assert.notEqual(r.decision,'hold');
 assert.ok(!r.current.holdReasons.some(s=>s.includes('未发现必须由本位置强制替换的短板')));
 const a=['reinhardt','cassidy','ashe','ana','zenyatta'],e=['reinhardt','mei','reaper','moira','lucio'];
 const r2=rankCandidates(a,e,1,{map:'close'});
 for(const d of r2.directions)if(d.direction==='antiRush')assert.match(d.title,/推进/);
});

test('clean zero-loss upgrade solving a confirmed critical gap yields consider decision',()=>{
 const a=['sigma','hanzo','torbjorn','ana','baptiste'],e=['orisa','pharah','cassidy','ana','lucio'];
 const r=rankCandidates(a,e,1,{pool:['ashe','soldier-76','cassidy'],map:'long'});
 assert.equal(r.decision,'consider');
 assert.equal(r.directions[0].kind,'candidate');
 assert.equal(r.directions[0].costs.length,0);
});

test('long-map aerial spread teams mark close-range healer swaps as critical geometry mismatch',()=>{
 const a=['dva','echo','emre','kiriko','zenyatta'],e=['wrecking-ball','widowmaker','shion','jetpack-cat','kiriko'];
 const c=compare(a,e,4,'brigitte',{map:'long'});
 assert.ok(c.lost.some(x=>x.key==='coordination:heal-geometry'&&x.priority==='critical'));
});
