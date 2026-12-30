/* OWPick 3.0.0-alpha · 能力卡引擎（独立原型，不接管正式推荐）。
 * 先建立整队需求，再比较换人前后。输出为定性建议，非模拟胜率。
 * 旧网站数据可作为 evidence / statScore，不能覆盖关键能力缺失。
 */
'use strict';
const CC=typeof module!=='undefined'?require('./hero-capabilities.js'):window.OWPickCapabilityCards;
const {cards,labels}=CC;
const Viability=typeof module!=='undefined'?require('./viability.js'):window.OWPickTacticalViability;
const present=(ids)=>ids.map(id=>cards[id]||null);
const name=c=>c.cn;
const uniq=a=>[...new Set(a)];
const threat=(cs,t)=>cs.filter(c=>c.threats.includes(t));
const role=(cs,r)=>cs.filter(c=>c.role===r);
const has=(c,key)=>c.primary.includes(key)||c.assist.includes(key);
const mapNote=map=>({
 long:'长枪线提高远距威胁；遮蔽与实际点位仍需确认。',
 close:'狭窄区域更利于贴身和区域控制，不能机械套用全图。',
 vertical:'高台和垂直接近更有价值，仍需确认具体战线。',
 unknown:'地图具体枪线未知，不假设站位。'
})[map]||'地图具体枪线未知，不假设站位。';
function team(ids){
 const all=present(ids), known=all.filter(Boolean), uncertain=known.filter(c=>c.status==='provisional');
 return {known, unknown:all.length-known.length, uncertain, complete:all.every(Boolean),
  threat:t=>threat(known,t),
  style:t=>known.filter(c=>c.role!=='support'&&c.styles.includes(t)),
  provide:(keys,filter=()=>true)=>{
   const ks=Array.isArray(keys)?keys:[keys];
   const main=known.filter(c=>filter(c)&&ks.some(k=>c.primary.includes(k)&&(c.status!=='provisional'||c.verified.includes(k))));
   // 未核对的主能力只能当辅助事实，避免将未知强行当成完整供给。
   const assist=known.filter(c=>filter(c)&&!main.includes(c)&&ks.some(k=>has(c,k)));
   const reliableAssist=assist.filter(c=>ks.some(k=>c.assist.includes(k)&&(c.verified.includes(k)||(c.status!=='provisional'&&(k!=='antiAir'||c.reliableAux.includes(k))))));
   return {main,assist,reliableAssist};
  }};
}
function assess(allies,enemies,{map='unknown',mode=allies.length}={}){
 const A=team(allies),E=team(enemies),issues=[];
 const lineupComplete=A.complete&&E.complete;
 const scope=A.unknown||E.unknown?'partial':A.uncertain.length||E.uncertain.length?'provisional':'draft';
 const makeSupply=(keys,filter)=>A.provide(keys,filter);
 const any=(s)=>s.main.length>0||s.assist.length>0;
 function need(key,label,demand,keys,{priority='important',origin='enemy',filter,required=1,allowAssist=true,assistNeeded=2,why='',alternatives=[],altCanCover=false,altFilter,alternateMin=1}={}){
  if(!demand.length)return;
  const supply=makeSupply(keys,filter);
  const alt=alternatives.length?makeSupply(alternatives,altFilter||filter):{main:[],assist:[],reliableAssist:[]};
  const reliableAssist=supply.reliableAssist;
  const alternateCovered=altCanCover&&alt.main.length>=2;
  const alternateUseful=alt.main.length>=alternateMin || (alt.main.length>0&&alt.main.length+alt.reliableAssist.length>=alternateMin) || alt.reliableAssist.length>=Math.max(2,alternateMin);
  let state=alternateCovered||supply.main.length>=required || (allowAssist&&supply.main.length>0&&supply.main.length+reliableAssist.length>=required)?'covered':
      supply.main.length>0 || (allowAssist&&supply.assist.length>=assistNeeded) || alternateUseful?'partial':
      (!A.complete || A.uncertain.length?'uncertain':'gap');
  if(!A.complete&&state==='gap')state='uncertain';
  issues.push({key,label,origin,priority,state,demand:uniq(demand.map(name)),
   required,primary:supply.main.map(name),assist:supply.assist.map(name),reliableAssist:supply.reliableAssist.map(name),alternate:uniq([...alt.main,...alt.assist].map(name)),
   reason:why,alternativeCovered:alternateCovered,conditional:(supply.main.length<required)||!lineupComplete||A.uncertain.length>0||E.uncertain.length>0});
 }
 const enemyAir=E.threat('air'),airAssist=E.threat('airAssist');
 if(enemyAir.length)need('air','空中输出压力',enemyAir,'antiAir',{
  priority:'critical',required:enemyAir.length>1?2:1,assistNeeded:2,allowAssist:true,
  why:'空中直接输出产生主要对空需求。天使的纯机动不计输出；飞天猫提供条件性辅助空中压力，主对空与可靠队友配合有价值，不要求人人换直射。'});
 if(airAssist.length)need('airAssist','辅助空中压力',airAssist,'antiAir',{priority:'contextual',alternatives:['vertical','peel'],why:'半个空中输出不等同双飞主火力，机动接近和辅助对空也可能足够。'});
 const enemyDive=E.threat('dive'), exposed=A.known.filter(c=>c.needs.includes('peel'));
 if(enemyDive.length&&exposed.length)need('peel','后排保护',enemyDive,'peel',{
  priority:'critical',required:enemyDive.length>=2&&exposed.length>=2?2:1,alternatives:['burstSave','disrupt'],
  why:'对方切入威胁针对我方脆弱枪线及支援；保护队友与自保不同，击退、控制和救援仍看站位。'});
 const enemyPoke=E.threat('poke'),longPoke=enemyPoke.filter(c=>c.range==='long'||c.range==='mid-long'||has(c,'longPressure')), close=A.known.filter(c=>c.role!=='support'&&c.range==='close');
 if((longPoke.length||enemyPoke.length>=2)&&close.length)need('approach','接近远程枪线',longPoke.length?longPoke:enemyPoke,['approach','engage','cover','barrier'],{
  priority:map==='long'&&longPoke.length>=2?'critical':map==='close'&&longPoke.length===1?'contextual':'important',alternatives:['speed','vertical'],
  why:'短手阵容面对远程压力，需要接近、遮挡或转点；不应该为了单一克制强迫短手走长枪线。'});
 if(longPoke.length>=2&&map==='long'){
  need('longLane','长枪线持续压制',longPoke,'longPressure',{priority:'critical',required:1,alternatives:['engage','vertical'],altFilter:c=>c.role!=='support',alternateMin:2,why:'长枪线面对多个远射程威胁时，必须保留稳定输出角度或可执行的接近手段。'});
  const exposedClose=A.known.filter(c=>c.role!=='support'&&['close','close-mid'].includes(c.range)&&!c.primary.some(k=>['engage','vertical','approach','longPressure'].includes(k)));
  const rush=A.known.filter(c=>c.role!=='support'&&c.styles[0]==='rush'),rushSupport=A.provide(['speed','approach']);
  if(exposedClose.length)issues.push({key:'shortAccess',label:'短射程接近长枪线的风险',priority:rush.length>=2&&rush.some(c=>c.role==='tank')&&rushSupport.main.length?'important':'critical',origin:'risk',state:'risk',
    demand:exposedClose.map(name),primary:rushSupport.main.map(name),assist:rushSupport.assist.map(name),alternate:[],conditional:true,
    reason:'缺乏可独立稳定接近的英雄，在开阔长枪线容易被压制。抱团加速、遮蔽和具体点位可缓解，不能仅凭破盾或光束判定获益。'});
 }
 if(E.threat('barrier').length)need('barrier','应对屏障',E.threat('barrier'),['barrierBreak','barrierBypass'],{
  alternatives:['engage','vertical','area','longPressure','pressure'],altCanCover:true,why:'破盾、穿盾或绕开枪线为不同解法；光束通常不能穿实体屏障。'});
 if(E.threat('intercept').length)need('intercept','应对射弹拦截',E.threat('intercept'),'beamBypass',{
  alternatives:['engage','vertical','area','pressure','longPressure'],altCanCover:true,why:'光束或非射弹攻击可以绕过部分射弹拦截；同时考虑距离、绕侧和逼冷却，不把屏障与矩阵混为一谈。'});
 const beamUsers=E.threat('beam'),interceptReliant=A.known.filter(c=>c.needs.includes('interceptReliance'));
 if(beamUsers.length>=2&&interceptReliant.length)issues.push({key:'interceptExposure',label:'依赖射弹防御受到多光束压力',priority:'critical',origin:'risk',state:'risk',demand:interceptReliant.map(name),primary:[],assist:[],alternate:[],conditional:true,reason:'多个光束能绕开射弹拦截；以拦截作为关键防御的近身英雄需要谨慎。充分机动、站位及队友保护可缓解，不能保证单个克制。'});
 if(E.threat('rush').length>=2||E.threat('control').length>=2)need('rush','阻断近身推进',uniq([...E.threat('rush'),...E.threat('control')]),['area','disrupt','peel'],{
  priority:'important',alternatives:['cover','mobility'],why:'区域控制和击退可缓解抱团推进，不代表能无条件阻止突进。'});
 if(E.threat('antiheal').length)need('antiheal','禁疗压力',E.threat('antiheal'),'cleanse',{
  priority:'important',alternatives:['cover','peel','burstSave','mobility'],
  why:'净化是直接应对手段；也可以通过遮挡、撤出和短时间保护缓解，必须考虑技能是否可用。'});
 const durable=E.threat('sustain'),enemyHealers=role(E.known,'support').filter(c=>has(c,'mainHeal'));
 if(durable.length&&enemyHealers.length)need('sustain','高续航对手',uniq([...durable,...enemyHealers]),['antiHeal','antiSustain'],{
  alternatives:['burst','pressure','boost'],why:'限制治疗或集中击杀可减少对方续航收益，不等于只推荐禁疗英雄。'});
 const friendlySupports=role(A.known,'support');
 // 治疗和前线是整体功能，而不是某一对英雄的克制分。
 if(friendlySupports.length||A.unknown||A.complete)need('mainHeal','持续治疗能力',A.known.filter(c=>c.role!=='support'),'mainHeal',{
  origin:'ally',priority:'critical',filter:c=>c.role==='support',alternatives:['remoteHeal','closeHeal'],
  why:'辅助治疗与主治疗分开。局部自疗和装备增益不能替代整个队伍的持续治疗。'});
 const distributed=A.known.filter(c=>c.role!=='support'&&(c.needs.includes('remoteSupport')||c.range==='long'||c.threats.includes('air')));
 if(distributed.length>=2)need('remoteHeal','分散队友的治疗覆盖',distributed,'remoteHeal',{
  origin:'ally',priority:distributed.length>=3?'critical':'important',filter:c=>c.role==='support',
  why:'高台、侧翼和前后分离的阵容需要远程/机动治疗；范围治疗不自然覆盖所有人。'});
 const rush=A.style('rush'), dive=A.style('dive'), poke=A.style('poke');
 if(rush.length>=2)need('closeHeal','抱团推进的治疗覆盖',rush,'closeHeal',{
  origin:'ally',priority:'important',filter:c=>c.role==='support',alternatives:['mainHeal'],
  why:'近身协作阵容受益于贴身治疗；单体也可能够用，要看持续治疗和站位。'});
 if(rush.length>=2&&enemyPoke.length)need('speed','转点和加速接近',rush,'speed',{
  origin:'ally',priority:'contextual',alternatives:['approach','barrier','mobility'],
  why:'加速是一个解法而非硬性需求，屏障、位移与路线也能解决接近。'});
 if(dive.length>=2)need('diveSupport','切入与后续协同',dive,['engage','vertical'],{
  origin:'ally',priority:'important',required:2,alternatives:['speed','remoteHeal'],
  why:'多角度切入需要至少有后续支援，单人冲阵不等于全队能跟上。'});
 if(poke.length>=2&&map==='vertical')need('highground','高台争夺与转点',poke,['vertical','mobility'],{
  origin:'ally',priority:'contextual',alternatives:['longPressure','barrier'],
  why:'当前点位若存在高台，垂直接近更有价值；不等于所有队友都必须能跳上去。'});
 const alliedAir=A.threat('air'),eAnti=E.provide('antiAir');
 if(alliedAir.length&&eAnti.main.length)issues.push({key:'airExposure',label:'己方空中受到可靠直射压力',priority:'important',origin:'risk',state:'risk',
   demand:eAnti.main.map(name),primary:[],assist:[],alternate:[],conditional:true,
   reason:'敌方有可靠直射，空中输出应依赖掩护和多角度压力；不因为出现直射就强制换掉飞机。'});
 const fragile=A.known.filter(c=>c.needs.includes('peel')),enemyBurst=E.threat('burst');
 if(enemyBurst.length>=2&&fragile.length>=2)need('burstSave','爆发救援',enemyBurst,'burstSave',{
  priority:'important',alternatives:['cover','peel','burstHeal'],why:'瞬时保命与稳定治疗不同，防守冷却和遮挡都有价值。'});
 // 同一位英雄能处理的多个任务可能共享注意力、射线或冷却，不是独立的两份战力。
 const family=k=>['mainHeal','remoteHeal','closeHeal'].includes(k)?'healing':
   ['air','airAssist'].includes(k)?'air':['peel','rush','burstSave'].includes(k)?'protection':k;
 function markCapacity(a,b,hero){
  const note=hero+' 同时承担「'+a.label+'」和「'+b.label+'」，需按战况分配注意力和技能，不能同时满额计算。';
  for(const x of [a,b]){x.capacityNotes=uniq([...(x.capacityNotes||[]),note]);x.conditional=true;}
 }
 const covered=issues.filter(x=>x.state==='covered'&&x.priority!=='contextual');
 for(let i=0;i<covered.length;i++)for(let j=i+1;j<covered.length;j++){
  const a=covered[i],b=covered[j];
  if(family(a.key)===family(b.key))continue;
  if(a.primary.length===1&&b.primary.length===1&&a.primary[0]===b.primary[0]&&(a.priority==='critical'||b.priority==='critical'))markCapacity(a,b,a.primary[0]);
 }
 const heal=covered.find(x=>x.key==='mainHeal'),air=covered.find(x=>x.key==='air');
 if(heal?.primary.length===1&&air&&air.primary.length<air.required){
  const sole=heal.primary[0],other=(air.reliableAssist||[]).filter(x=>x!==sole);
  if((air.reliableAssist||[]).includes(sole)&&air.primary.length+other.length<air.required)markCapacity(air,heal,sole);
 }
 const primaryPlans=Object.fromEntries(['dive','rush','poke'].map(p=>[p,A.known.filter(c=>c.role!=='support'&&c.styles[0]===p).map(name)]));
 return {mode,allies:allies.slice(),enemies:enemies.slice(),knownAllies:A.known.length,knownEnemies:E.known.length,
   unknownAllies:A.unknown,unknownEnemies:E.unknown,provisionalAllies:A.uncertain.map(name),provisionalEnemies:E.uncertain.map(name),
   scope,issues,primaryPlans,mapNote:mapNote(map),teamStyles:{dive:dive.map(name),rush:rush.map(name),poke:poke.map(name)},
   notice:'能力卡描述潜在战术功能，不保证实际交火、技能命中或胜率。'};
}
const stateRank={gap:0,uncertain:0,partial:1,covered:2};
/** 每个对手独立列出有利和不利机制，不能因为整队需求已覆盖而隐藏个人不利对位。 */
function opponentView(candidate,enemies,evidence){
 const c=cards[candidate];if(!c)return [];
 return enemies.map(id=>{
  const e=cards[id],old=evidence?.byEnemy?.[id],positive=[],negative=[],directUp=[],directDown=[];
  const up=(why,major=false)=>{positive.push(why);if(major)directUp.push(why);};
  const down=(why,major=false)=>{negative.push(why);if(major)directDown.push(why);};
  if(!e)return {id,name:id||'未知英雄',positive,negative,marker:['unknown'],data:'unknown'};
  if(id===candidate)return {id,name:e.cn,positive,negative,marker:['unknown'],data:'mirror'};
  if((e.threats.includes('air')||e.threats.includes('airAssist'))&&has(c,'antiAir'))
   up((c.primary.includes('antiAir')?'可靠':'辅助')+'对空能压缩其空中活动空间（看射程和视野）',c.primary.includes('antiAir')&&e.threats.includes('air'));
  if(e.threats.includes('dive')&&has(c,'peel'))up('保护或限制突进，能够应对其切入（辅助，不单独判硬克）');
  if(e.threats.includes('intercept')&&has(c,'beamBypass'))up('非射弹攻击可绕开部分射弹拦截（需要有效射程）',c.primary.includes('beamBypass')&&e.primary.includes('intercept'));
  if(e.threats.includes('barrier')&&(has(c,'barrierBreak')||has(c,'barrierBypass')))up('具备破盾或绕过屏障能力（看距离与技能形态）',c.primary.includes('barrierBreak')||c.primary.includes('barrierBypass'));
  if(e.threats.includes('sustain')&&has(c,'antiHeal'))up('限制治疗可针对高续航',c.primary.includes('antiHeal'));
  if(e.threats.includes('antiheal')&&has(c,'cleanse'))up('净化可解除部分禁疗/负面效果（受冷却限制）',c.primary.includes('cleanse'));
  if(e.threats.includes('intercept')&&['shot','mixed'].includes(c.attackType))
   down('其射弹拦截能够压制'+(c.attackType==='mixed'?'部分飞射物攻击':'主要枪械或射弹攻击')+'（依赖朝向和冷却）',e.primary.includes('intercept')&&c.attackType==='shot');
  if(e.threats.includes('beam')&&c.needs.includes('interceptReliance'))down('其光束可绕过自身依赖的射弹防御',true);
  if(e.threats.includes('dive')&&c.needs.includes('peel'))down('其切入可能压缩自己的输出/治疗空间，需要保护和撤退');
  if(e.primary.includes('antiAir')&&c.threats.includes('air'))down('其可靠远程对空可限制自己的空中输出',true);
  if(e.threats.includes('antiheal')&&c.primary.includes('sustain'))down('其禁疗可抑制自身续航（技能窗口内）',true);
  // 对前线短手的区域限制与对屏障的压力是通用能力相互作用，不针对单个英雄硬写。
  if(['close','close-mid'].includes(c.range)&&(e.threats.includes('area')||e.threats.includes('control'))&&
    ['area','disrupt','peel'].some(k=>e.primary.includes(k))&&!c.primary.some(k=>['vertical','engage','selfSave'].includes(k)))
    down('其区域封锁或控制可阻碍自身近距离接近、撤离或治疗连线',true);
  if(c.primary.includes('barrier')&&(has(e,'barrierBreak')||has(e,'barrierBypass')))
    down('其破盾或绕盾能力会削弱自身前线屏障，需看有效距离',e.primary.includes('barrierBreak')||e.primary.includes('barrierBypass'));
  if(old?.relation==='advantage')up('旧对位证据支持本方优势'+(old.reason?'：'+old.reason:''),true);
  if(old?.relation==='disadvantage')down('旧对位证据支持对手优势'+(old.reason?'：'+old.reason:''),true);
  // 主要方向优先。较弱的相反机制仍在逐个详情中显示，不与主方向等权。
  const hasMajor=directUp.length||directDown.length;
  const marker=hasMajor?[...(directUp.length?['up']:[]),...(directDown.length?['down']:[])]:
   [...(positive.length?['up']:[]),...(negative.length?['down']:[])];
  return {id,name:e.cn,positive:uniq(positive),negative:uniq(negative),majorPositive:uniq(directUp),majorNegative:uniq(directDown),marker:marker.length?marker:['unknown'],conditional:!hasMajor,data:old?.relation||'unknown',dataConflict:!!old?.conflict};
 });
}
function compare(allies,enemies,slot,candidate,opts={}){
 if(!Number.isInteger(slot)||slot<0||slot>=allies.length)throw Error('无效的自己位置');
 const cur=cards[allies[slot]],next=cards[candidate];
 if(!cur||!next)return {kind:'unknown',text:'当前或候选英雄缺少能力卡。',candidate};
 if(cur.role!==next.role)return {kind:'invalid',text:'当前原型仅允许同职责比较。',candidate};
 if(allies.some((id,i)=>i!==slot&&id===candidate))return {kind:'invalid',text:'队友已选该英雄。',candidate};
 if(cur.id===next.id)return {kind:'hold',text:'保留当前英雄。',candidate};
 const after=allies.slice();after[slot]=candidate;
 const before=assess(allies,enemies,opts),post=assess(after,enemies,opts);
 const pre=new Map(before.issues.map(i=>[i.key,i])),aft=new Map(post.issues.map(i=>[i.key,i]));
 const improved=[],lost=[],conditions=[],changes=[];
 for(const k of new Set([...pre.keys(),...aft.keys()])){
  const b=pre.get(k),a=aft.get(k),i=a||b;
  const row={key:k,label:i.label,priority:i.priority,origin:i.origin,affected:(a||b).demand.slice(),from:b?.state||'notRequired',to:a?.state||'notRequired'};
  if(b?.state===a?.state){
    if(a?.state==='risk'&&a.demand.length>b.demand.length){changes.push(row);lost.push({...row,reason:'风险覆盖人数增加：'+a.reason});}
    continue;
  }
  changes.push(row);
  if(b?.state==='risk'&&!a){
    // 不再暴露并非一定更好，还可能失去独有的压力角度。
    improved.push({...row,reason:'此项暴露降低；需比较原有火力功能。'});
  }else if(a?.state==='risk'&&b?.state!=='risk')lost.push({...row,reason:a.reason});
  else if(b&&a&&stateRank[a.state]>stateRank[b.state]){
   if(k==='intercept'&&!next.primary.includes('beamBypass')&&a.alternativeCovered){
    improved.push({...row,label:'通过角度或逼技能缓解射弹拦截',to:'partial',reason:'候选没有可靠直接绕过拦截的主要攻击；可改变交火角度或逼出冷却，不是直接克制。'});
    conditions.push('射弹拦截仍可限制主要枪械，需队友或不同角度。');
   }else if(k==='barrier'&&a.alternativeCovered&&!next.primary.some(k=>['barrierBreak','barrierBypass'].includes(k))){
    improved.push({...row,label:'通过交叉火力或绕侧缓解屏障',to:'partial',reason:'候选不具备主要破盾/穿盾能力，只有队伍角度和持续火力能够缓解。'});
    conditions.push('屏障仍能挡住枪线，需确认绕侧或集火机会。');
   }else improved.push({...row,reason:a.reason});
  }
  else if(b&&a&&stateRank[a.state]<stateRank[b.state])lost.push({...row,reason:a.reason});
  else if(!b&&a&&['gap','uncertain','partial'].includes(a.state))lost.push({...row,reason:'换人引入新的阵容需求：'+a.reason});
  else if(b&&!a&&b.origin==='ally')conditions.push('换人改变原有打法需求：'+b.label+'，不视为自动补齐。');
 }
 // 不把舍弃唯一垂直压力/治疗/掩护直接当作改进。
 const rest=allies.filter((_,i)=>i!==slot).map(x=>cards[x]).filter(Boolean);
 const uniqueThreats=cur.threats.filter(t=>['air','dive','poke'].includes(t)&&!next.threats.includes(t)&&!rest.some(x=>x.threats.includes(t)));
 for(const t of uniqueThreats)conditions.push('可能失去我方唯一的'+CC.threatLabels[t]+'角度；请结合地图与队友考虑。');
 for(const k of ['mainHeal','remoteHeal','peel','antiAir','speed','barrier']){
  if(cur.primary.includes(k)&&!has(next,k)&&!rest.some(c=>has(c,k))&&!lost.some(x=>x.key===k)){
   const relevant=before.issues.some(i=>i.primary.includes(cur.cn)&&i.state==='covered');
   if(relevant)conditions.push('失去唯一主要能力：'+labels[k]+'，具体影响取决于实际站位。');
  }
 }
 for(const p of ['dive','rush','poke']){
  const b=before.primaryPlans[p],a=post.primaryPlans[p];
  if(b.length>=2&&a.length<b.length&&b.includes(cur.cn)&&!a.includes(next.cn))conditions.push('可能削弱原有'+({dive:'协同突进',rush:'抱团推进',poke:'交叉枪线'})[p]+'：换掉 '+cur.cn+' 后，相关核心英雄由 '+b.length+' 名变为 '+a.length+' 名。');
 }
 for(const note of uniq(post.issues.flatMap(i=>i.capacityNotes||[])))if(!before.issues.some(i=>i.capacityNotes?.includes(note)))conditions.push(note);
 const evidence=opts.evidence?.[candidate]||null;
 const matchups=opponentView(candidate,enemies,evidence),currentMatchups=opponentView(cur.id,enemies,opts.currentEvidence);
 const viability=Viability.evaluateViability(candidate,after,enemies,{map:opts.map,matchups,mateEvidence:opts.mateEvidence||{}});
 const beforeViability=Viability.evaluateViability(cur.id,allies,enemies,{map:opts.map,matchups:currentMatchups,mateEvidence:opts.mateEvidence||{}});
 // 风险改善也是换人的独立收益：即使队友仍承担同类风险，也不能抹掉候选个人风险的下降。
 const riskLabel={
  'stacked-contact':'脱离叠加正面火力与控制','stacked-dive':'降低自身遭多重切入风险','stacked-air':'脱离多名可靠对空的压制',
  'stacked-recovery':'降低禁疗与近身压力对自疗的限制','recovery-window':'降低自身续航受到禁疗的风险','major-overlap':'降低多个主要不利对位的叠加风险'
 };
 const riskRank={clear:0,conditional:1,blocked:2};
 const bRisk=new Map(beforeViability.risks.map(r=>[r.key,r])),aRisk=new Map(viability.risks.map(r=>[r.key,r]));
 for(const key of new Set([...bRisk.keys(),...aRisk.keys()])){
  const b=bRisk.get(key),a=aRisk.get(key),oldLevel=b?.level||'clear',newLevel=a?.level||'clear';
  const less=b&&a&&b.enemies.some(n=>!a.enemies.includes(n))&&!a.enemies.some(n=>!b.enemies.includes(n));
  const more=b&&a&&a.enemies.some(n=>!b.enemies.includes(n))&&!b.enemies.some(n=>!a.enemies.includes(n));
  const directionKey='personal:'+key;
  const label=riskLabel[key]||'降低当前英雄暴露风险';
  if(riskRank[oldLevel]>riskRank[newLevel]||oldLevel===newLevel&&less){
   const affected=b.enemies.filter(n=>!a?.enemies.includes(n));
   const row={key:directionKey,label,priority:oldLevel==='blocked'||key==='stacked-air'||key==='stacked-recovery'?'critical':'important',origin:'personal',affected:affected.length?affected:b.enemies,from:'risk',to:newLevel==='clear'?'covered':'partial',
    reason:'换掉 '+cur.cn+' 后，候选 '+next.cn+' 的个人叠加暴露降低；仍需保留其他队友的风险提示。'};
   improved.push(row);changes.push(row);
  }else if(riskRank[newLevel]>riskRank[oldLevel]||oldLevel===newLevel&&more){
   const row={key:directionKey,label:'引入新的个人风险：'+({'stacked-contact':'正面持续火力与控制','stacked-dive':'多重切入','stacked-air':'多名可靠对空','stacked-recovery':'禁疗与近身火力','recovery-window':'禁疗限制自身恢复','major-overlap':'多个主要不利对位叠加'}[key]||key),priority:newLevel==='blocked'?'critical':'important',origin:'personal',affected:a.enemies,from:oldLevel==='clear'?'notRequired':'partial',to:'risk',reason:a.reason};
   lost.push(row);changes.push(row);
  }
 }
 // 对同一名对手比较两个英雄已核对的主要对位，避免把未知直接等同于脱离劣势。
 const currentPairs=new Map(currentMatchups.map(m=>[m.id,m]));
 const betterPairs=[],worsePairs=[];
 for(const m of matchups){
  const b=currentPairs.get(m.id);if(!b||m.dataConflict||b.dataConflict)continue;
  const oldDown=b.marker.includes('down'),newDown=m.marker.includes('down');
  const oldClearUp=!!b.majorPositive?.length&&!oldDown,newClearUp=!!m.majorPositive?.length&&!newDown;
  if(oldDown&&newClearUp)betterPairs.push(m.name);
  else if(oldClearUp&&newDown)worsePairs.push(m.name);
 }
 if(betterPairs.length){
  const row={key:'personal:pair',label:'改善当前英雄的明确不利对位',priority:'important',origin:'personal',affected:betterPairs,from:'risk',to:'partial',reason:'候选对同一对手具备主要有利依据，而当前英雄存在主要劣势；并不等于已经解决全队所有威胁。'};
  improved.push(row);changes.push(row);
 }
 if(worsePairs.length){
  const row={key:'personal:pair-loss',label:'原先有利对位转为不利',priority:'important',origin:'personal',affected:worsePairs,from:'covered',to:'risk',reason:'换人后失去当前对位优势，需要权衡或队伍支援。'};
  lost.push(row);changes.push(row);
 }
 // 向对方视角做一次同样的需求评估：我方加入新的威胁后，对方是否有相应应对能力。
 // 只认可与候选新增功能直接相关的新缺口，不把已有的同一弱点重复算多次。
 const enemyBefore=assess(enemies,allies,opts),enemyAfter=assess(enemies,after,opts);
 const beforeEnemy=new Map(enemyBefore.issues.map(i=>[i.key,i]));
 const exploitKinds={
  air:{title:'利用敌方缺乏可靠对空',trigger:c=>c.threats.includes('air')},
  peel:{title:'利用敌方后排保护不足',trigger:c=>c.threats.includes('dive')},
  approach:{title:'利用敌方接近长枪线困难',trigger:c=>c.threats.includes('poke')&&c.primary.includes('longPressure')},
  longLane:{title:'利用敌方远程枪线不足',trigger:c=>c.threats.includes('poke')&&c.primary.includes('longPressure')},
  barrier:{title:'利用敌方缺乏屏障应对方式',trigger:c=>c.threats.includes('barrier')&&c.primary.includes('barrier')},
  intercept:{title:'利用敌方射弹受限且缺少替代手段',trigger:c=>c.threats.includes('intercept')&&c.primary.includes('intercept')},
  rush:{title:'利用敌方反推进和区域控制不足',trigger:c=>c.role!=='support'&&c.styles[0]==='rush'&&c.threats.includes('rush')},
  sustain:{title:'利用敌方限制续航的手段不足',trigger:c=>c.threats.includes('sustain')&&c.primary.includes('sustain')},
 };
 // 敌方有缺口只是必要条件，还要有候选本人能够执行的打法。
 const reliable=(c,k)=>c.primary.includes(k)&&(c.status!=='provisional'||c.verified.includes(k));
 const route=next.primary.some(k=>['engage','vertical','approach'].includes(k)&&reliable(next,k));
 const closeRange=['close','close-mid'].includes(next.range);
 const openLane=['long','vertical'].includes(opts.map);
 const coordinatedRush=rest.some(c=>c.role==='tank'&&c.styles[0]==='rush')&&rest.some(c=>['speed','cover','barrier','approach'].some(k=>reliable(c,k)));
 const diveFollow=rest.some(c=>c.role!=='support'&&c.styles[0]==='dive'&&['engage','vertical'].some(k=>reliable(c,k)));
 const remoteSupport=rest.some(c=>c.role==='support'&&reliable(c,'remoteHeal'));
 function executeOpportunity(key){
  if(key==='peel'){
   if(!route||openLane&&!reliable(next,'vertical')&&opts.map==='vertical')return null;
   return diveFollow&&remoteSupport?[]:['敌方保护不足，但仍需可达后排的路线、撤退和后续火力；单人切入仅作条件机会。'];
  }
  if(key==='rush'){
   if(openLane&&closeRange&&(!route||!coordinatedRush))return null;
   if(!coordinatedRush)return ['需要己方前线同步推进、可用加速或掩护，不能把自保控制当作主动推进。'];
  }
  if(key==='sustain'&&closeRange&&openLane&&!route&&!coordinatedRush)return null;
  if(key==='air')return ['必须有可用飞行路线、遮蔽与队友治疗，不能只凭敌方缺对空。'];
  if((key==='barrier'||key==='intercept')&&closeRange&&openLane&&!route&&!coordinatedRush)return null;
  return [];
 }
 for(const a of enemyAfter.issues){
  const rule=exploitKinds[a.key],b=beforeEnemy.get(a.key);
  if(!rule||!rule.trigger(next)||rule.trigger(cur)||a.origin!=='enemy'||!a.demand.includes(next.cn))continue;
  // 不把未知能力当作没有能力。部分覆盖只在对方原先确实没有这一需求、且仍缺主要应对时列为条件机会。
  if(!['gap','partial'].includes(a.state)||a.state==='partial'&&a.primary.length>0)continue;
  if(b&&['gap','partial'].includes(b.state))continue;
  if(enemyAfter.unknownAllies>0)continue;
  const execution=executeOpportunity(a.key);if(execution===null)continue;
  const row={key:'exploit:'+a.key,label:rule.title,priority:'important',origin:'opportunity',affected:a.demand.slice(),
   from:'notRequired',to:a.state==='gap'&&!execution.length?'covered':'partial',reason:'候选引入可执行的新威胁；对方已识别阵容没有可靠主应对或仅有条件性辅助。'+(execution.length?'执行条件：'+execution.join('；'):'')};
  improved.push(row);changes.push(row);conditions.push(...execution);
  if(a.state==='partial'||enemyAfter.provisionalAllies.length)conditions.push('敌方有潜在辅助应对或未核对能力，机会需结合实际交战确认。');
  if(a.key==='air'&&opts.map==='close')conditions.push('当前地图近距离点位或低顶区域可能限制飞行，需要可利用的空中路线。');
  if(a.key==='peel')conditions.push('敌方保护技能可能仍然可用。');
 }
 const partial=before.scope!=='draft'||post.scope!=='draft';
 const criticalLoss=lost.some(x=>x.priority==='critical');
 const substantiveGain=improved.some(x=>x.priority!=='contextual');
 const strongGain=improved.some(x=>x.priority!=='contextual'&&(x.to==='covered'||x.from==='risk'));
 let kind='hold';
 if(lost.length&&improved.length)kind='tradeoff';
 else if(lost.length&&!improved.length)kind=criticalLoss?'avoid':'tradeoff';
 else if(substantiveGain)kind=partial||conditions.length||!strongGain?'conditional':'candidate';
 else if(partial)kind='unknown';
 const unresolvedCritical=post.issues.filter(i=>i.priority==='critical'&&i.state!=='covered').map(i=>({key:i.key,label:i.label,state:i.state,affected:i.demand.slice(),why:i.reason}));
 if(unresolvedCritical.length&&kind==='candidate'){kind='conditional';conditions.push('仍有未解决的重要威胁，请由队友或另一战术方向补足。');}
 if(evidence?.kind==='conflict'){if(kind==='candidate')kind='conditional';conditions.push('已有对位数据来源有冲突，需人工复核。');}
 if(evidence?.risks?.length){if(kind==='candidate')kind='conditional';conditions.push('现有引擎提示风险：'+evidence.risks.join('；'));}
 // 相对收益筛选：新引入多重主要劣势且伴随另一种接触风险，
 // 在缺少分别处理这些危险的队友时，不因单个局部优势放进权衡推荐。
 const overlap=viability.risks.find(x=>x.key==='major-overlap');
 const relatedNew=viability.risks.filter(x=>x.key!=='major-overlap'&&(!bRisk.has(x.key)||riskRank[x.level]>riskRank[bRisk.get(x.key).level]||x.enemies.some(n=>!bRisk.get(x.key).enemies.includes(n))));
 const overlapNew=overlap&&(!bRisk.has(overlap.key)||overlap.enemies.some(n=>!bRisk.get(overlap.key).enemies.includes(n)));
 const overlappingContact=viability.risks.filter(x=>['stacked-contact','stacked-dive','stacked-air','stacked-recovery'].includes(x.key)&&x.enemies.some(n=>overlap?.enemies.includes(n)));
 const contactWorse=overlapNew&&overlappingContact.length>0&&lost.some(x=>x.origin==='personal'&&x.key!=='personal:pair-loss');
 const actuallyCompensated=overlap?.compensation.covered&&overlap.compensation.tools.length>0&&overlap.compensation.healing.length>0;
 const newPrimaryDown=matchups.some(m=>m.majorNegative?.length&&!currentPairs.get(m.id)?.majorNegative?.length);
 const criticalSaved=improved.some(x=>x.priority==='critical'&&x.to==='covered'&&x.origin!=='opportunity');
 // 有可靠自保并实际针对多名敌方核心威胁时，保留为条件选项，不将不同的危险简单相加。
 const defensible=next.selfDefense.some(k=>['bubble','resistControl','escape','briefInvuln'].includes(k));
 const directAnswers=enemies.map(id=>cards[id]).filter(e=>e&&(next.primary.includes('beamBypass')&&e.threats.includes('intercept')&&has(e,'intercept')||next.primary.includes('antiAir')&&e.threats.includes('air')||next.primary.includes('cleanse')&&e.threats.includes('antiheal')||next.primary.includes('antiHeal')&&e.threats.includes('sustain')));
 const meaningfulDirect=defensible&&directAnswers.length>=2;
 if(viability.status!=='blocked'&&overlapNew&&!actuallyCompensated&&!criticalSaved&&!meaningfulDirect&&((relatedNew.length&&lost.some(x=>x.origin==='personal'))||(contactWorse&&newPrimaryDown))){
  const risk={key:'new-overlap-outweighs-local-gain',level:'blocked',enemies:uniq([...(overlap.enemies||[]),...relatedNew.flatMap(x=>x.enemies),...overlappingContact.flatMap(x=>x.enemies)]),reason:'局部收益不足以抵消新引入的多重主要不利对位与接触风险；队伍缺少可分别处理这些威胁的支持，不进入推荐方向。',compensation:overlap.compensation};
  viability.risks.push(risk);viability.status='blocked';
 }
 if(viability.status==='blocked'){kind='avoid';conditions.push('战术可行性筛选：'+viability.risks.filter(x=>x.level==='blocked').map(x=>x.reason+'（'+x.enemies.join('、')+'）').join('；'));}
 else if(viability.status==='conditional'){if(kind==='candidate')kind='conditional';conditions.push(...viability.risks.map(x=>x.reason+'（'+x.enemies.join('、')+'）'));}
 return {candidate,current:cur.id,currentName:cur.cn,candidateName:next.cn,kind,improved,lost,matchups,viability,beforeViability,capabilityNote:next.note,conditions:uniq(conditions),unresolvedCritical,changes,before,after:post,enemyBefore,enemyAfter,
  evidence,text:({candidate:'改善整队关键需求且未发现功能代价，可尝试；非实测胜率。',conditional:'可能改善阵容，存在未确认能力或打法代价；仅条件推荐。',tradeoff:'同时有收益或潜在代价，需根据实际战况决定。',avoid:'会扩大关键阵容缺口，不宜作为默认换人。',unknown:'已识别信息不足，不给强制换人结论。',hold:'未发现值得强制换人的阵容改善。'})[kind]};
}
/* 按需要解决的战术目标挑选不同方向，不把前三名当成三个相似高分英雄。
 * 每个方向最多一个首选；同方向的其他英雄放在其备选里。不足三个不凑数。
 */
const DIRECTION={
 air:['air','airAssist','airExposure'],
 protection:['peel','rush','burstSave'],
 pressure:['longLane','approach','shortAccess'],
 engage:['diveSupport','highground','speed'],
 mitigation:['barrier','intercept','interceptExposure'],
 sustain:['antiheal','sustain'],
 healing:['mainHeal','remoteHeal','closeHeal']
};
const DIRECTION_CN={personal:'规避当前英雄的不利对位与叠加风险',enemyAir:'利用敌方对空缺口',enemyBackline:'利用敌方保护缺口',enemyRange:'利用敌方枪线弱点',enemyDefense:'利用敌方防御应对缺口',enemySustain:'利用敌方续航应对缺口',air:'处理空中压力',protection:'保护后排与反突进',pressure:'处理远程枪线与有效射程',engage:'切入、高台和转点',mitigation:'应对敌方防御机制',sustain:'处理禁疗与敌方续航',healing:'补齐我方治疗覆盖'};
const EXPLOIT_DIR={air:'enemyAir',peel:'enemyBackline',approach:'enemyRange',longLane:'enemyRange',barrier:'enemyDefense',intercept:'enemyDefense',rush:'enemyBackline',sustain:'enemySustain'};
const directionOf=key=>key.startsWith('personal:')?'personal':key.startsWith('exploit:')?EXPLOIT_DIR[key.split(':')[1]]:Object.keys(DIRECTION).find(dir=>DIRECTION[dir].includes(key));
function diverseDirections(rows,limit=3){
 const acceptableTradeoff=r=>r.kind==='tradeoff'&&r.viability?.status!=='blocked'&&r.improved.some(x=>x.priority!=='contextual')&&!r.lost.some(x=>x.priority==='critical');
 // 高风险权衡可以留在详情，但不可把新增不可补偿的叠加暴露作为首选。
 const mainTradeoff=r=>acceptableTradeoff(r)&&!r.viability?.risks.some(x=>x.key==='major-overlap'&&!x.compensation.covered&&r.lost.some(l=>l.key==='personal:major-overlap'||l.key==='personal:pair-loss'));
 const active=rows.filter(r=>r.kind==='candidate'||r.kind==='conditional'||mainTradeoff(r));
 const pairs=[];
 for(const [index,r] of active.entries()){
  const seen=new Set();
  for(const change of r.improved){
   const dir=directionOf(change.key);
   if(!dir||seen.has(dir)||change.priority==='contextual')continue;
   seen.add(dir);
   const reasons=r.improved.filter(x=>directionOf(x.key)===dir);
   const critical=reasons.some(x=>x.priority==='critical');
   const complete=reasons.some(x=>x.to==='covered'||x.from==='risk');
   pairs.push({dir,r,index,critical,complete,reasons});
  }
 }
 const kindPriority={candidate:0,conditional:1,tradeoff:2};
 const order=(a,b)=>Number(b.critical)-Number(a.critical)||Number(b.complete)-Number(a.complete)||kindPriority[a.r.kind]-kindPriority[b.r.kind]||a.index-b.index;
 pairs.sort(order);
 // 区分实际动作，不把“减少个人暴露”和“补枪线”这类相同动作包装成两个方向。
 const tacticalSignature=r=>{
  const c=cards[r.candidate],g=r.improved.filter(i=>i.priority!=='contextual').map(i=>i.key);
  if(!c)return null;
  if(c.threats.includes('air'))return {style:'air',keys:g.filter(k=>!k.startsWith('personal:'))};
  if(c.role==='damage'&&c.styles[0]==='poke'&&['mid-long','long'].includes(c.range)&&c.primary.includes('longPressure')&&!c.threats.includes('air'))
   return {style:'long-poke',keys:g.filter(k=>!k.startsWith('personal:'))};
  if(c.role!=='support'&&c.styles[0]==='dive'&&c.primary.includes('engage')&&!c.threats.includes('air'))
   return {style:'dive',keys:g.filter(k=>!k.startsWith('personal:'))};
  return {style:c.role+':'+c.styles[0]+':'+c.range,keys:g};
 };
 const sameTactic=(a,b,{alternatives=false}={})=>{
  const x=tacticalSignature(a),y=tacticalSignature(b);
  if(!x||!y||x.style!==y.style)return false;
  if(alternatives&&!x.keys.length&&!y.keys.length)return true;
  if(!x.keys.length||!y.keys.length)return false;
  // 保留本质不同的空战、反切、救援、净化等功能。只有关键收益相同或完全包含时才折叠。
  const equalOrSubset=(u,v)=>u.every(k=>v.includes(k));
  return equalOrSubset(x.keys,y.keys)||equalOrSubset(y.keys,x.keys);
 };
 const usedDir=new Set(),usedHero=new Set(),out=[],selected=[];
 for(const p of pairs){
  if(usedDir.has(p.dir)||usedHero.has(p.r.candidate)||selected.some(q=>sameTactic(q.r,p.r)))continue;
  usedDir.add(p.dir);usedHero.add(p.r.candidate);selected.push(p);
  out.push({direction:p.dir,title:DIRECTION_CN[p.dir],priority:p.critical?'critical':'important',
   hero:p.r.candidate,heroName:p.r.candidateName,kind:p.r.kind,reason:p.reasons.map(x=>x.label),
   gains:p.r.improved.map(x=>x.label),effects:p.r.improved.map(x=>({label:x.label,affected:x.affected||[],origin:x.origin,reason:x.reason})),abilityNote:p.r.capabilityNote||'',matchups:p.r.matchups||[],disadvantages:(p.r.matchups||[]).filter(x=>x.negative.length).map(x=>({enemy:x.name,reasons:x.negative})),evidenceTargets:(p.r.evidence?.targets||[]).map(id=>cards[id]?.cn||id),costs:p.r.lost.map(x=>x.label),remaining:(p.r.unresolvedCritical||[]).map(x=>({label:x.label,state:x.state})),conditions:p.r.conditions,
   viability:p.r.viability,evidence:p.r.evidence?.kind||'unknown',alternatives:[]});
  if(out.length>=limit)break;
 }
 // 只有在方向已经确定后才列同方向替代；不会把某个方向首选在别处重复列成备选。
 const alternativeUsed=new Set();
 for(const [i,d] of out.entries()){
  const added=new Set();
  d.alternatives=pairs.filter(p=>((p.dir===d.direction&&sameTactic(selected[i].r,p.r,{alternatives:true}))||sameTactic(selected[i].r,p.r))&&!usedHero.has(p.r.candidate)&&!alternativeUsed.has(p.r.candidate))
    .filter(p=>!added.has(p.r.candidate)&&added.add(p.r.candidate)).slice(0,2).map(p=>{
     alternativeUsed.add(p.r.candidate);
     return {hero:p.r.candidate,heroName:p.r.candidateName,kind:p.r.kind,conditions:p.r.conditions};
    });
 }
 const tradeoffs=rows.filter(r=>acceptableTradeoff(r)&&!usedHero.has(r.candidate)&&!alternativeUsed.has(r.candidate)).slice(0,3).map(r=>({
  hero:r.candidate,heroName:r.candidateName,kind:'tradeoff',gains:r.improved.map(x=>x.label),costs:r.lost.map(x=>x.label),remaining:(r.unresolvedCritical||[]).map(x=>({label:x.label,state:x.state})),conditions:r.conditions
 }));
 const blocked=rows.filter(r=>r.viability?.status==='blocked'&&r.improved.some(i=>i.priority!=='contextual')).slice(0,3).map(r=>({hero:r.candidate,heroName:r.candidateName,risks:r.viability.risks.filter(x=>x.level==='blocked'),gains:r.improved.map(x=>x.label)}));
 return {directions:out,tradeoffs,blocked,notice:out.length?'不同方向是不同战术解法，并非要求一个英雄克制所有对手。':'没有足够明确的整队改善，不强行凑推荐；保留现英雄或查看有代价的备选。'};
}
function rankCandidates(allies,enemies,slot,{pool=null,evidence={},statScore={},...opts}={}){
 if(!Number.isInteger(slot)||slot<0||slot>=allies.length)throw Error('无效的自己位置');
 const cur=cards[allies[slot]];
 if(!cur)return {status:'unknown',rows:[],text:'当前英雄尚未识别。'};
 const allow=pool===null?null:new Set(pool);
 const ids=Object.values(cards).filter(c=>c.role===cur.role&&c.id!==cur.id&&(!allow||allow.has(c.id))&&!allies.some((id,i)=>i!==slot&&id===c.id)).map(c=>c.id);
 if(!ids.length)return {status:'empty',rows:[],text:'当前英雄池/职责没有可选候选，不扩大英雄池。'};
 const rows=ids.map(id=>compare(allies,enemies,slot,id,{...opts,evidence}));
 const group={candidate:0,conditional:1,hold:2,tradeoff:3,unknown:4,avoid:5,invalid:6};
 const sev={critical:0,important:1,contextual:2};
 const bestGain=r=>Math.min(3,...r.improved.map(x=>sev[x.priority]??3));
 const evidenceRank=r=>({supported:0,mixed:1,unknown:2,conflict:3})[r.evidence?.kind||'unknown']??2;
 // 旧统计只在定性战术组、关键收益和证据等级相同后排序；它不能把风险候选提为首选。
 const score=id=>Number.isFinite(statScore[id])?statScore[id]:null;
 rows.sort((a,b)=>{
  let r=group[a.kind]-group[b.kind]||bestGain(a)-bestGain(b)||evidenceRank(a)-evidenceRank(b);
  if(r)return r;
  const x=score(a.candidate),y=score(b.candidate);
  if(x!==null&&y!==null&&x!==y)return y-x;
  return a.candidate.localeCompare(b.candidate);
 });
 const diversity=diverseDirections(rows);
 const decision=diversity.directions.some(r=>r.kind==='candidate')?'consider':diversity.directions.length?'review':rows.every(r=>r.kind==='unknown')?'unknown':'hold';
 return {status:'ok',decision,rows,...diversity,text:({consider:'有明确整队功能改善，可优先尝试。',review:'有条件候选，先确认战术能否执行。',unknown:'信息不足，维持当前选择或按手感。',hold:'未找到低风险、有明确整队改善的换人，不强制换人。'})[decision]};
}
if(typeof module!=='undefined')module.exports={assess,compare,rankCandidates,diverseDirections,opponentView,cards};
if(typeof window!=='undefined')window.OWPickTacticalAlpha={assess,compare,rankCandidates,diverseDirections,opponentView,cards};
