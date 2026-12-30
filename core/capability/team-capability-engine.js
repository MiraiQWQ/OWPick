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
  style:t=>known.filter(c=>c.role!=='support'&&c.styles[0]===t),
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
  filter:c=>c.weapon?.primary!=='unknown'||c.verified.includes('antiAir'),priority:'critical',required:enemyAir.length+airAssist.length>1?2:1,assistNeeded:2,allowAssist:true,
  why:'空中直接输出产生主要对空需求。天使的纯机动不计输出；飞天猫提供条件性辅助空中压力，主对空与可靠队友配合有价值，不要求人人换直射。'});
 if(airAssist.length)need('airAssist','辅助空中压力',airAssist,'antiAir',{priority:'contextual',alternatives:['vertical','peel'],why:'半个空中输出不等同双飞主火力，机动接近和辅助对空也可能足够。'});
 const enemyDive=E.threat('dive'), exposed=A.known.filter(c=>c.needs.includes('peel'));
 if(enemyDive.length&&exposed.length)need('peel','后排保护',enemyDive,'peel',{
  priority:enemyDive.every(c=>c.status==='provisional')?'important':'critical',required:enemyDive.length>=2&&exposed.length>=2?2:1,alternatives:['burstSave','disrupt'],
  why:'对方切入威胁针对我方脆弱枪线及支援；保护队友与自保不同，击退、控制和救援仍看站位。'});
 const enemyPoke=E.threat('poke'),longPoke=enemyPoke.filter(c=>c.range==='long'||c.range==='mid-long'||has(c,'longPressure')), close=A.known.filter(c=>c.role!=='support'&&c.range==='close');
 const friendlyLane=A.known.filter(c=>c.role!=='tank'&&remoteTarget(c)&&(c.needs.includes('peel')||['long','mid-long'].includes(c.range)));
 if(map==='long'&&longPoke.length>=2&&friendlyLane.length>=2)need('longCover','长枪线持续前线掩护',longPoke,['barrier','cover'],{
  priority:'critical',filter:c=>c.role==='tank'&&c.engagement.station==='front'&&!short(c),alternatives:['engage','vertical'],altFilter:c=>c.role==='tank',
  why:'远程输出与支援需要可持续争夺的中远距离掩护。短射程贴身推进不是等价方案；切入牵制属于另一条件打法。'});
 const openApproach=map==='long'||map==='vertical'||longPoke.length>=2;
 if((longPoke.length||enemyPoke.length>=2)&&close.length)need('approach','接近远程枪线',longPoke.length?longPoke:enemyPoke,['approach','engage','cover','barrier'],{
  priority:map==='long'&&longPoke.length>=2?'critical':map==='close'&&longPoke.length===1?'contextual':'important',
  allowAssist:!openApproach,
  filter:openApproach?(c=>!short(c)||c.engagement.access==='active-dive'||main(c,'vertical')||(main(c,'approach')&&canRetreat(c))):undefined,
  alternatives:['speed','vertical'],
  why:'短手阵容面对远程压力，需要可靠远距掩护、主动机动或转点；纯地面短手前排和局部加速不等同稳定接近。'});
 if(longPoke.length>=2&&map==='long'){
  need('longLane','长枪线持续压制',longPoke,'longPressure',{priority:'critical',required:1,alternatives:['engage','vertical'],altFilter:c=>c.role!=='support'&&(c.engagement.access==='active-dive'||main(c,'vertical')),alternateMin:2,why:'长枪线面对多个远射程威胁时，必须保留稳定输出角度或可执行的接近手段。'});
  const exposedClose=A.known.filter(c=>c.role!=='support'&&['close','close-mid'].includes(c.range)&&!(c.engagement.access==='active-dive'||main(c,'vertical')||main(c,'longPressure')));
  const rush=A.known.filter(c=>c.role!=='support'&&c.styles[0]==='rush'),rushSupport=A.provide(['speed','approach'],c=>c.role==='support'||!short(c));
  if(exposedClose.length)issues.push({key:'shortAccess',label:'短射程接近长枪线的风险',priority:rush.length>=2&&rush.some(c=>c.role==='tank')&&rushSupport.main.length?'important':'critical',origin:'risk',state:'risk',
    demand:exposedClose.map(name),primary:rushSupport.main.map(name),assist:rushSupport.assist.map(name),alternate:[],conditional:true,
    reason:'缺乏可独立稳定接近的英雄，在开阔长枪线容易被压制。抱团加速、遮蔽和具体点位可缓解，不能仅凭破盾或光束判定获益。'});
 }
 if(E.threat('barrier').length)need('barrier','应对屏障',E.threat('barrier'),['barrierBreak','barrierBypass'],{
  alternatives:['engage','vertical','area','longPressure','pressure'],altCanCover:true,why:'破盾、穿盾或绕开枪线为不同解法；光束通常不能穿实体屏障。'});
 if(E.threat('intercept').length)need('intercept','应对射弹拦截',E.threat('intercept'),'beamBypass',{
  alternatives:['engage','vertical','area','pressure','longPressure'],altCanCover:true,why:'光束或非射弹攻击可以绕过部分射弹拦截；同时考虑距离、绕侧和逼冷却，不把屏障与矩阵混为一谈。'});
 const beamUsers=E.threat('beam'),interceptReliant=A.known.filter(c=>c.needs.includes('interceptReliance'));
 const enemyZone=E.threat('control').filter(c=>c.role!=='support');
 if(beamUsers.length>=2&&enemyZone.length)need('stableFront','多光束和区域控制下的前线稳定性',uniq([...beamUsers,...enemyZone]),'front',{
  priority:'important',filter:c=>c.role==='tank'&&c.engagement.station==='front'&&!c.needs.includes('interceptReliance')&&c.selfDefense.some(k=>['bubble','resistControl','stance','briefInvuln'].includes(k)),
  why:'面对多个可绕过射弹拦截的机制，需要不只靠拦截的保护或抗控前线。仍需考虑站位和其他威胁。'});
 if(beamUsers.length>=2&&interceptReliant.length)issues.push({key:'interceptExposure',label:'依赖射弹防御受到多光束压力',priority:'critical',origin:'risk',state:'risk',demand:interceptReliant.map(name),primary:[],assist:[],alternate:[],conditional:true,reason:'多个光束能绕开射弹拦截；以拦截作为关键防御的近身英雄需要谨慎。充分机动、站位及队友保护可缓解，不能保证单个克制。'});
 if(E.threat('rush').length>=2||E.threat('control').length>=2)need('rush','阻断近身推进',uniq([...E.threat('rush'),...E.threat('control')]),['area','disrupt','peel'],{
  priority:'important',alternatives:['cover','mobility'],why:'区域控制和击退可缓解抱团推进，不代表能无条件阻止突进。'});
 if(E.threat('antiheal').length)need('antiheal','禁疗压力',E.threat('antiheal'),'cleanse',{
  priority:'important',allowAssist:false,alternatives:['cover','burstSave'],
  why:'净化是直接应对手段；也可以通过遮挡、撤出和短时间保命技能缓解，后排控制不能替代净化。'});
 const durable=E.threat('sustain'),enemyHealers=role(E.known,'support').filter(c=>has(c,'mainHeal'));
 if(durable.length&&enemyHealers.length)need('sustain','高续航对手',uniq([...durable,...enemyHealers]),['antiHeal','antiSustain'],{
  alternatives:['burst','pressure','boost'],why:'限制治疗或集中击杀可减少对方续航收益，不等于只推荐禁疗英雄。'});
 const friendlySupports=role(A.known,'support');
 // 治疗和前线是整体功能，而不是某一对英雄的克制分。
 if(friendlySupports.length||A.unknown||A.complete)need('mainHeal','持续治疗能力',A.known.filter(c=>c.role!=='support'),'mainHeal',{
  origin:'ally',priority:'critical',filter:c=>c.role==='support',allowAssist:false,alternatives:['burstHeal'],
  why:mode===6?'6v6 双坦前线承受更高伤害，副治疗或局部抬血不能替代持续主治疗。':'辅助治疗与主治疗分开。局部自疗和近距光环不能替代整个队伍的持续治疗。'});
 const distributed=A.known.filter(c=>c.role!=='support'&&(c.needs.includes('remoteSupport')||c.range==='long'||c.threats.includes('air')));
 const hasAirAlly=A.known.some(c=>c.role!=='support'&&c.threats.includes('air'));
 if(distributed.length>=2||hasAirAlly)need('remoteHeal','分散队友的治疗覆盖',distributed.length?distributed:A.known.filter(c=>c.threats.includes('air')),'remoteHeal',{
  origin:'ally',priority:distributed.length>=3||hasAirAlly?'critical':'important',allowAssist:false,
  filter:c=>c.role==='support'&&c.healing&&!['close','close-mid'].includes(c.healing.reach),
  why:'高台、侧翼、空中和前后分离的阵容需要远程/机动主治疗；近距光环和有限治疗包无法稳定覆盖。'});
 // 分散阵容不能把唯一单目标治疗的覆盖视为三个独立医疗通道。
 const remoteIssue=issues.find(i=>i.key==='remoteHeal');
 if(remoteIssue&&distributed.length>=3&&remoteIssue.primary.length===1){
  const healer=A.known.find(c=>c.cn===remoteIssue.primary[0]);
  if(healer?.healing&&/targeted|single|tracking/i.test(healer.healing.type)){
   remoteIssue.conditional=true;
   remoteIssue.capacityNotes=[healer.cn+' 的治疗主要逐个目标处理，多个分散队友同时受压时需其他支援或回撤路线。'];
  }
 }
 const rush=A.style('rush'), dive=A.style('dive'), poke=A.style('poke');
 if(rush.length>=2)need('closeHeal','抱团推进的治疗覆盖',rush,'closeHeal',{
  origin:'ally',priority:'important',filter:c=>c.role==='support',alternatives:[],
  why:'近身协作阵容受益于贴身范围治疗；单体远程奶需要更谨慎的站位，不视为提供抱团群奶。'});
 if(rush.length>=2&&enemyPoke.length)need('speed','转点和加速接近',rush,'speed',{
  origin:'ally',priority:'contextual',alternatives:['approach','barrier'],
  why:'加速是一个解法而非硬性需求，屏障与路线也能解决接近；个人位移不等于全队加速。'});
 if(dive.length>=2)need('diveSupport','切入与后续协同',dive,['engage','vertical'],{
  origin:'ally',priority:'important',required:2,alternatives:['speed','remoteHeal'],
  why:'多角度切入需要至少有后续支援，单人冲阵不等于全队能跟上。'});
 if(poke.length>=2&&map==='vertical')need('highground','高台争夺与转点',poke,'vertical',{
  origin:'ally',priority:'contextual',alternatives:['longPressure','barrier'],
  why:'当前点位若存在高台，垂直接近更有价值；水平机动并不能代替垂直路线，也不要求所有队友跳上去。'});
 const alliedAir=A.threat('air'),eAnti=E.provide('antiAir',c=>reliableAir(c));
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
// 一条交战规则只能产生有明确执行条件的机制证据，网站相关性不能升级为克制。
const main=(c,k)=>c.primary.includes(k)&&(c.status!=='provisional'||c.verified.includes(k));
const rangeGroup={close:0,'close-mid':1,mid:2,'mid-long':3,long:4};
const short=c=>['close','close-mid'].includes(c.range);
const dive=c=>c.engagement.access==='active-dive';
const air=c=>c.engagement.access==='air-angle';
const front=c=>c.engagement.station==='front'||c.engagement.station==='roaming-front'||c.engagement.station==='close-front';
const remoteTarget=c=>c.engagement.station==='lane'||c.engagement.station==='support';
const primaryInterceptable=c=>c.weapon?.interceptable==='yes';
const reliableAir=c=>c.verified.includes('antiAir')||main(c,'antiAir')&&['hitscan','beam'].includes(c.weapon?.primary);
const defensiveControl=c=>['contact','sustained'].includes(c.engagement.stop)&&['hinder','displace','hard-control'].includes(c.engagement.stopEffect);
const canRetreat=c=>['active','ally-dependent'].includes(c.engagement.escape);
function engagementAgainst(a,b,{map='unknown'}={}){
 const out=[];
 const add=(id,reason,strong,condition)=>out.push({id,reason,strong:!!strong,condition:condition||''});
 const bothFront=front(a)&&front(b);
 const normalLine=!dive(a)&&!dive(b)&&!air(a)&&!air(b);
 const shared=bothFront||normalLine&&(!short(a)||short(b)||map==='close');
 const potentialReach=dive(a)&&!air(b);
 const needsVertical=map==='vertical'&&remoteTarget(b)&&b.range==='long';
 const activeReach=potentialReach&&(!needsVertical||main(a,'vertical'));
 const contactReach=bothFront||activeReach||shared;
 const window=a.status!=='provisional';
 if((b.threats.includes('air')||b.threats.includes('airAssist'))&&has(a,'antiAir')){
  const reliable=reliableAir(a), independently=a.role!=='support';
  add('anti-air',reliable?'可靠对空可限制飞行活动空间':'辅助对空可在视野和治疗空档形成压力',reliable&&b.threats.includes('air')&&(independently||a.verified.includes('antiAir')),
   '需要视野、距离与输出窗口；辅助对空还受治疗任务限制。');
 }
 if(air(a)&&b.role!=='support'&&!reliableAir(b)&&short(b)&&!main(b,'vertical')){
  add('air-angle','空中角度可以避开大部分地面近身压力',map!=='close'&&window,'仅在有飞行路线、遮蔽和治疗时成立。');
 }
 // 主动切后排与被动反击是不同方向；机动目标可以选择不与站桩前线交火。
 if(potentialReach&&remoteTarget(b)&&b.needs.includes('peel')){
  const hasBacklineDefense=b.selfDefense.some(k=>['turret','temporaryHealth','stance','briefInvuln','bubble'].includes(k));
  const heavyAntiTankFire=a.role==='tank'&&b.primary.includes('barrierBreak')&&b.threats.includes('burst')&&!a.selfDefense.includes('intercept')&&!a.selfDefense.includes('briefInvuln');
  const canForce=activeReach&&!defensiveControl(b)&&!canRetreat(b)&&!hasBacklineDefense&&!heavyAntiTankFire;
  add('backline-access','能主动接近其枪线或后排，压缩输出/治疗空间',canForce&&window&&b.status!=='provisional',
   (heavyAntiTankFire?'目标具备高爆发重火力形态，无拦截/无敌的大体型坦克贴脸需先逼出火力窗口。':
    hasBacklineDefense?'目标具备炮台/过载/格挡等反侧翼自保机制，需先清部署物或逼出冷却。':
    needsVertical&&!main(a,'vertical')?'目标若处于高台，须有可走的地面/楼梯路线，水平机动不直接视为高台对策。':'需确认进退路线、目标保护和队友后续火力；不等于单杀。'));
 }
 if(dive(b)&&has(a,'peel')&&(defensiveControl(a)||['window','sustained'].includes(a.engagement.stop))){
  const reliable=defensiveControl(a)&&main(a,'peel')&&window&&b.role!=='tank';
  add('contact-denial',reliable?'在对方切入的接触距离内有可靠保护或控制':'反突控制仅在技能窗口和队友附近生效',
   reliable&&(!air(b)||main(a,'antiAir')),'对方可以绕过站位或等待冷却，不能保证限制所有切入。');
 }else if(dive(b)&&has(a,'peel'))add('peel-window','具备条件性反突保护或打断',false,'需确认是否保护实际被切入的目标。');
 if(b.threats.includes('intercept')&&has(a,'beamBypass')){
  const alternateDefense=b.selfDefense.some(k=>['resistControl','bubble','stance','barrier','briefInvuln'].includes(k));
  const closeVsBarrierIntercept=map==='close'&&b.selfDefense.includes('barrier')&&b.selfDefense.includes('intercept')&&!b.selfDefense.includes('resistControl')&&!b.selfDefense.includes('bubble');
  const closeBurstTank=b.role==='tank'&&b.threats.includes('burst')&&short(b)&&a.role==='tank'&&dive(a)&&!a.threats.includes('burst')&&!a.selfDefense.includes('bubble')&&!a.selfDefense.includes('resistControl');
  const roleCanForce=a.role!=='support'||b.role!=='tank';
  const beamContact=contactReach||(dive(b)&&a.role==='support');
  const direct=main(a,'beamBypass')&&a.weapon?.interceptable==='no'&&roleCanForce&&beamContact&&(!short(a)||bothFront||activeReach||dive(b)||map==='close')&&(b.needs.includes('interceptReliance')||!alternateDefense||closeVsBarrierIntercept)&&!closeBurstTank;
  add('beam-vs-intercept','非射弹攻击能绕开部分射弹拦截',direct&&window,closeBurstTank?'虽然电击绕过拦截，但对手近身爆发对大体型切入威胁极高，不构成单向压制。':!roleCanForce?'支援光束可绕过拦截补伤害，但单人不足以压制满编前线坦克。':alternateDefense&&!b.needs.includes('interceptReliance')?'对手还有另一种核心防御，绕过拦截不等于限制其整体战术。':'必须处在有效射程；不会自动解决实体屏障与位移。');
 }
 if(a.threats.includes('intercept')&&has(a,'intercept')&&(primaryInterceptable(b)||b.weapon?.secondaryInterceptable==='yes'||b.weapon?.interceptable==='unknown'&&['shot','mixed'].includes(b.attackType))){
  const primaryDenied=primaryInterceptable(b)&&b.weapon.core!=='mixed-contact'&&!(b.weapon.secondaryInterceptable==='no'&&['alternate-fire','mode'].includes(b.weapon.activation));
  const canPursue=activeReach&&(remoteTarget(b)||bothFront)&&!dive(b)&&!canRetreat(b);
  const sustainedLine=shared&&a.engagement.denial==='repeatable'&&!dive(b);
  const hasAltCombatDefense=b.selfDefense.some(k=>['resistControl','barrier','briefInvuln','turret','selfHeal','stance','bubble'].includes(k));
  const canDeny=main(a,'intercept')&&primaryDenied&&(canPursue||sustainedLine)&&!hasAltCombatDefense;
  add('intercept-vs-shot',primaryInterceptable(b)?'射弹拦截可限制其常规枪械或投射物':'只能限制部分备用攻击或尚待确认的射弹',
   canDeny&&window,hasAltCombatDefense?'对手具备强固抗控、屏障、炮台或无敌等其他核心防御，拦截不能单向压制。':'依赖朝向、资源与实际接触；不能把大招、临时光束或位移机动算成常规射弹，也不能无条件追击所有人。');
 }
 if(b.needs.includes('interceptReliance')&&((a.threats.includes('beam')&&has(a,'beamBypass'))||has(a,'barrierBypass'))&&!out.some(v=>v.id==='beam-vs-intercept')){
  const isBeam=a.threats.includes('beam')&&main(a,'beamBypass')&&a.weapon?.interceptable==='no'&&(a.role!=='support'||b.role!=='tank');
  const isPierce=main(a,'barrierBypass')&&a.role!=='support';
  add('beam-vs-defense',isBeam?'光束能绕过其依赖的射弹防御':'近战/穿盾攻击能绕过其依赖的射弹防御',(isBeam||isPierce)&&contactReach&&window,'接触距离与机动路线决定能否发挥。');
 }
 if(a.role==='damage'&&short(a)&&main(a,'burst')&&main(a,'pressure')&&b.role==='tank'&&short(b)&&contactReach&&!b.selfDefense.includes('intercept')&&!b.selfDefense.includes('resistControl')&&!b.selfDefense.includes('bubble')&&!b.threats.includes('burst')){
  add('close-anti-tank','近身持续爆发火力对缺乏拦截与抗控的大体型前线威胁显著',window&&(map==='close'||dive(b)||bothFront||shared),'依赖近身交火距离；若对手保留位移撤离或屏障拉扯仍需队友追击。');
 }
 if(a.role==='tank'&&bothFront&&a.selfDefense.includes('resistControl')&&main(a,'disrupt')&&b.role==='tank'&&b.weapon?.primary==='melee'&&short(b)){
  add('front-anti-melee','抗控与击退机制在正面交锋中显著限制纯近战前线',window,'依赖强固与控制技能冷却管理；对手仍可通过地形绕开或队友加速拉扯。');
 }
 if(b.threats.includes('barrier')&&(has(a,'barrierBreak')||has(a,'barrierBypass'))){
  const hasInterceptCounter=b.selfDefense.includes('intercept')&&primaryInterceptable(a)&&!has(a,'barrierBypass');
  const direct=((main(a,'barrierBreak')&&(!short(a)||shared))||(main(a,'barrierBypass')&&contactReach))&&!hasInterceptCounter;
  add('barrier-counter','能够破坏屏障或以特定攻击越过屏障',direct&&window,hasInterceptCounter?'对手同时具备射弹拦截/吸收机制，破盾与吸收互有窗口，不构成单向克制。':'破盾需要时间和集火；绕盾不等于攻击所有被保护队友。');
 }
 if(a.primary.includes('barrier')&&b.engagement.station==='lane'&&primaryInterceptable(b)&&!dive(b)){
  add('barrier-cover','屏障可以遮挡来自正面枪线的射弹',false,'只能遮挡实际射线，需考虑侧翼、破盾和屏障资源。');
 }
 if(b.threats.includes('sustain')&&has(a,'antiHeal')){
  const heavySelfHeal=b.recoveryReliance==='high'||(b.recoveryReliance==='secondary'&&b.role==='tank');
  add('anti-recovery','禁疗可以切断其自疗或依赖治疗的恢复窗口',main(a,'antiHeal')&&heavySelfHeal&&window,
   '必须命中且未被净化；不以禁疗大招当常驻。');
 }
 if(b.threats.includes('antiheal')&&has(a,'cleanse')){
  add('cleanse-antiheal','净化可以解除其禁疗，保留队伍恢复窗口',main(a,'cleanse')&&window&&main(b,'antiHeal'),'团队功能克制：受技能冷却和站位限制。');
 }
 if(has(a,'weaken')&&b.role!=='tank'&&(b.engagement.hasPressure||b.role==='support')){
  add('weaken-output','弱化减益能限制目标的伤害或其向队友提供的治疗',false,'必须进入技能实际覆盖范围并命中；弱化不是禁疗，也不会直接封锁位移技能。');
 }
 if(b.recoveryReliance==='high'&&has(a,'antiSustain')){
  add('focus-sustain','易伤/集中火力可削弱持续自疗交换能力',main(a,'antiSustain')&&window,'需要队伍能够集火，不能承诺单杀。');
 }
 if(short(b)&&b.engagement.station==='close-front'&&has(a,'area')&&(a.engagement.stop==='sustained'||main(a,'area'))&&shared){
  add('zone-pressure','近身英雄进入区域时容易被封锁或分割',map==='close'&&main(a,'area')&&defensiveControl(a)&&a.engagement.stop==='sustained'&&!canRetreat(b)&&window,'只在其实际必须经过受控区域时成立；减速不等于封锁位移。');
 }
 const ar=rangeGroup[a.range],br=rangeGroup[b.range];
 if(map==='long'&&main(a,'longPressure')&&a.engagement.hasPressure&&Number.isInteger(ar)&&Number.isInteger(br)&&ar>br&&
   short(b)&&!dive(b)&&!air(b)&&!main(b,'approach')&&!main(b,'vertical')){
  add('range-denial','长枪线的有效射程压缩其近距离输出机会',window,'点位并非实测，需要确认实际路线与遮蔽物。');
 }
 return out;
}
// Existing live database already has source-tracked 5v5/6v6 patch history.
// A relay may not infer the effect of a newly changed mechanic from an obsolete card.
function pendingPatch(card,opts={}){
 const mode=opts.mode===6?'6v6':'5v5';
 const records=opts.patches?.[card.id]||[];
 const fresh=records.filter(p=>typeof p.d==='string'&&p.d>card.provenance.auditDate&&(!p.m||p.m===mode||p.m==='all'||p.m==='both')&&p.k!=='bugfix');
 if(!fresh.length)return [];
 const meaningful=/(重做|移除|新增|重新|改为|现在|位移|弹道|飞射物|射程|范围|减速|击退|禁疗|净化|屏障|控制|冷却|伤害减免|rework|removed|added|instead|now |range|projectil|movement|knockback|slow|cleanse|anti.heal|barrier|cooldown|recovery|damage reduction)/i;
 return fresh.filter(p=>(p.g||[]).some(g=>meaningful.test([g[0],...(g[1]||[]).map(v=>v[0])].join(' ')))).map(p=>({date:p.d,mode:p.m||mode,title:p.t||'',abilities:(p.g||[]).map(g=>g[0]).filter(Boolean)}));
}
/** 正反方向以同一个机制函数推导；潜在威胁和旧统计不画成确定三角。 */
function opponentView(candidate,enemies,evidence,opts={}){
 const c=cards[candidate];if(!c)return [];
 return enemies.map(id=>{
  const e=cards[id],old=evidence?.byEnemy?.[id];
  if(!e||id===candidate)return {id,name:e?.cn||id||'未知英雄',positive:[],negative:[],majorPositive:[],majorNegative:[],potential:[],marker:['unknown'],data:id===candidate?'mirror':'unknown'};
  const pending=[...pendingPatch(c,opts).map(p=>({...p,hero:c.cn})),...pendingPatch(e,opts).map(p=>({...p,hero:e.cn}))];
  const apply=v=>pending.length?{...v,strong:false,condition:(v.condition||'')+' 当前模式出现新机制补丁，尚待复核。'}:v;
  const forward=engagementAgainst(c,e,opts).map(apply),reverse=engagementAgainst(e,c,opts).map(apply);
  const directUp=forward.filter(v=>v.strong).map(v=>v.reason),directDown=reverse.filter(v=>v.strong).map(v=>v.reason);
  const potential=[...forward.filter(v=>!v.strong).map(v=>({direction:'up',...v})),...reverse.filter(v=>!v.strong).map(v=>({direction:'down',...v}))];
  const marker=[...(directUp.length?['up']:[]),...(directDown.length?['down']:[])];
  const oldRelation=old?.relation||'unknown';
  const conflict=!!old?.conflict||(oldRelation==='advantage'&&directDown.length&&!directUp.length)||(oldRelation==='disadvantage'&&directUp.length&&!directDown.length);
  return {id,name:e.cn,positive:uniq(directUp),negative:uniq(directDown),majorPositive:uniq(directUp),majorNegative:uniq(directDown),
   potential,pendingPatch:pending,marker:marker.length?marker:['unknown'],conditional:!marker.length,
   data:oldRelation,dataReason:old?.reason||'',dataConflict:!!conflict};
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
    else if(a?.state==='risk'&&b.demand.includes(cur.cn)&&!a.demand.includes(next.cn)){changes.push(row);improved.push({...row,affected:[cur.cn],from:'risk',to:'covered',reason:'换人后本位置脱离该高风险暴露（队友仍需留意）：'+a.reason});}
    continue;
  }
  changes.push(row);
  if(b?.state==='risk'&&!a){
    // 不再暴露并非一定更好，还可能失去独有的压力角度。
    improved.push({...row,reason:'此项暴露降低；需比较原有火力功能。'});
  }else if(a?.state==='risk'&&b?.state!=='risk')lost.push({...row,reason:a.reason});
  else if(b&&a&&stateRank[a.state]>stateRank[b.state]){
   if(k==='intercept'&&!next.primary.includes('beamBypass')&&a.alternativeCovered){
    improved.push({...row,label:'通过角度或逼技能缓解射弹拦截',directness:'alternative',to:'partial',reason:'候选没有可靠直接绕过拦截的主要攻击；可改变交火角度或逼出冷却，不是直接克制。'});
    conditions.push('射弹拦截仍可限制主要枪械，需队友或不同角度。');
   }else if(k==='barrier'&&a.alternativeCovered&&!next.primary.some(k=>['barrierBreak','barrierBypass'].includes(k))){
    improved.push({...row,label:'通过交叉火力或绕侧缓解屏障',directness:'alternative',to:'partial',reason:'候选不具备主要破盾/穿盾能力，只有队伍角度和持续火力能够缓解。'});
    conditions.push('屏障仍能挡住枪线，需确认绕侧或集火机会。');
   }else if(k==='antiheal'&&!main(next,'cleanse')){
    // 无净化能力的遮挡/保命技能不能冒充直接解除禁疗
    conditions.push('候选无净化技能，仅能通过遮挡或保命冷却有限缓解禁疗压力。');
   }else{
    const marginal=b.state==='partial'&&i.priority!=='critical'&&!['antiheal','burstSave','sustain','mainHeal','remoteHeal','peel'].includes(k)&&(b.assist.includes(cur.cn)||b.reliableAssist?.includes(cur.cn));
    improved.push({...row,marginal,reason:a.reason});
   }
  }
  else if(b&&a&&stateRank[a.state]<stateRank[b.state])lost.push({...row,reason:a.reason});
  else if(!b&&a&&['gap','uncertain','partial'].includes(a.state))lost.push({...row,label:'引入新需求：'+a.label,origin:'new-need',priority:a.priority==='critical'?'important':'contextual',reason:'换人后阵容新增此项需求（并非原英雄失去该技能）：'+a.reason});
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
 // 保留原阵容协同，并显式区分单人可以执行的打法与需要队友共同执行的打法。
 const ownPlan=c=>{
  if(c.role==='support'){
   return {kind:'support',needs:[],enables:['mainHeal','remoteHeal','closeHeal','speed','peel','cleanse','boost','burstSave'].filter(k=>main(c,k))};
  }
  if(air(c))return {kind:'air-angle',needs:['视野和空中路线',...(rest.some(a=>a.role==='support'&&main(a,'remoteHeal'))?[]:['可靠远程治疗或可退回队友的路线'])],enables:['空中独立角度']};
  if(dive(c)){
   const partner=rest.some(a=>a.role!=='support'&&dive(a)),cover=rest.some(a=>a.role!=='support'&&main(a,'longPressure'));
   const healer=rest.some(a=>a.role==='support'&&main(a,'remoteHeal'));
   return {kind:'dive',needs:[...(partner||cover?[]:['需要另一输出角度的牵制']),...(healer?[]:['需要可接近治疗或独立撤退路线'])],enables:[partner?'同步切入':cover?'趁队友枪线牵制切入':'单人主动接近']};
  }
  if(c.styles[0]==='rush')return {kind:'rush',needs:rest.some(a=>a.role==='tank'&&front(a))||c.role==='tank'?[]:['需要可跟进的前线'],enables:['正面推进']};
  return {kind:'poke',needs:[],enables:['稳定枪线']};
 };
 const priorPlan=ownPlan(cur),nextPlan=ownPlan(next);
 if(nextPlan.kind!==priorPlan.kind&&nextPlan.needs.length)conditions.push(...nextPlan.needs.map(s=>'新打法条件：'+s));
 if(cur.role==='support'){
  const healKeys=['mainHeal','remoteHeal','closeHeal'];
  const depends=k=>k==='remoteHeal'?rest.filter(a=>a.role!=='support'&&(dive(a)||air(a)||a.range==='long')):k==='closeHeal'?rest.filter(a=>a.role!=='support'&&a.styles[0]==='rush'):rest.filter(a=>a.role!=='support');
  for(const key of healKeys){
   if(!main(cur,key)||main(next,key)||!depends(key).length)continue;
   const backups=rest.filter(a=>a.role==='support'&&main(a,key));
   if(!backups.length&&!lost.some(l=>l.key===key)){
    lost.push({key:'coordination:'+key,label:'失去原阵容主要'+labels[key],priority:key==='closeHeal'?'important':'critical',origin:'coordination',affected:depends(key).map(name),from:'covered',to:'risk',reason:'换人后缺少同一主要治疗功能，不能用个人对位改善抵消。'});
   }
  }
  if(main(cur,'speed')&&!main(next,'speed')&&rest.some(a=>a.role!=='support'&&a.styles[0]==='rush')&&!rest.some(a=>main(a,'speed')))
   lost.push({key:'coordination:speed',label:'原有抱团推进失去主要加速',priority:'important',origin:'coordination',affected:rest.filter(a=>a.role!=='support'&&a.styles[0]==='rush').map(name),from:'covered',to:'risk',reason:'团队加速服务原有正面打法，换人后需重新调整接近方式。'});
  // 治疗几何不匹配：分散/空中/多切入阵容换入纯近距辅助时，显式提示覆盖受限
  const spreadAllies=rest.filter(a=>a.role!=='support'&&(a.threats.includes('air')||a.needs.includes('remoteSupport')||a.range==='long'));
  if(next.healing&&next.healing.reach==='close'&&(spreadAllies.length>=2||spreadAllies.some(a=>a.threats.includes('air')))){
   lost.push({key:'coordination:heal-geometry',label:'近距治疗难以覆盖空中或分散队友',priority:opts.map==='long'&&spreadAllies.length>=2?'critical':'important',origin:'coordination',affected:spreadAllies.map(name),from:'covered',to:'risk',reason:next.cn+' 依赖近距离治疗范围，面对空中、高台或分散切入队友时覆盖受限。'});
  }
 }
 // Double-air coverage: preserve a scarce long-range hitscan line; one shorter hitscan is not automatically equivalent.
 const airEnemies=enemies.map(id=>cards[id]).filter(c=>c?.threats.includes('air'));
 const longAir=c=>main(c,'antiAir')&&c.weapon?.primary==='hitscan'&&['long','mid-long'].includes(c.range);
 if(airEnemies.length>=2&&longAir(cur)&&!longAir(next)&&!rest.some(c=>c.role!=='support'&&longAir(c))&&opts.map!=='close'){
  lost.push({key:'airRange',label:'双空中火力下失去主要远距对空',priority:'critical',origin:'coordination',affected:airEnemies.map(name),from:'covered',to:'risk',reason:'虽可能仍有中距离直射，但失去当前唯一主要远距处理方式。队友辅助对空不可自然承担主要输出职责。'});
 }
 if(airEnemies.length&&!main(cur,'antiAir')&&(cur.reliableAux.includes('antiAir')||cur.verified.includes('antiAir'))&&!has(next,'antiAir')){
  conditions.push('换走 '+cur.cn+' 会失去辅助对空牵制，需确认其他队友能处理空中压力。');
 }
 // 6v6 双坦角色互补与前线连续性评估
 if(opts.mode===6&&cur.role==='tank'){
  const otherTank=rest.find(a=>a.role==='tank');
  if(otherTank){
   if(cur.selfDefense.includes('bubble')&&dive(otherTank)&&!next.selfDefense.includes('bubble')){
    lost.push({key:'coordination:tank-bubble',label:'失去充能护盾对切入队友的进场保护',priority:'important',origin:'coordination',affected:[otherTank.cn],from:'covered',to:'risk',reason:'查莉娅套泡保护切入坦克的协同被拆散，队友进场容错下降。'});
   }
   if(dive(cur)&&dive(otherTank)&&!dive(next)&&opts.map==='vertical'){
    conditions.push('拆散原有的双切入坦克协同（'+cur.cn+'+'+otherTank.cn+'），高台图集火同步性会下降。');
   }
   if(dive(next)&&dive(otherTank)&&!dive(cur)&&rest.filter(a=>a.role!=='tank'&&a.needs.includes('peel')).length>=2){
    conditions.push('换后成为双切入坦克，我方后排缺少持续正面掩护，需依赖多角度压制与队友自保。');
   }
   if(!dive(next)&&!dive(otherTank)&&short(next)&&short(otherTank)&&['long','vertical'].includes(opts.map)){
    lost.push({key:'coordination:double-short-tank',label:'双短手正面坦克在当前地形缺乏高台与远程接触能力',priority:'important',origin:'coordination',affected:[next.cn,otherTank.cn],from:'covered',to:'risk',reason:'两名坦克均缺少远距掩护或垂直接近手段，容易在长枪/高台地形被风筝。'});
   }
  }
 }
 const evidence=opts.evidence?.[candidate]||null;
 const matchups=opponentView(candidate,enemies,evidence,opts),currentMatchups=opponentView(cur.id,enemies,opts.currentEvidence,opts);
 const patchPending=uniq([...matchups.flatMap(m=>(m.pendingPatch||[]).map(p=>p.hero+' '+p.date+' '+p.mode)),...rest.flatMap(a=>pendingPatch(a,opts).map(p=>a.cn+' '+p.date+' '+p.mode))]);
 if(patchPending.length)conditions.push('存在新机制补丁未复核：'+patchPending.join('、')+'。暂不把旧技能判断当确定对位。');
 const mateMechanics=Object.fromEntries(rest.map(a=>[a.id,Object.fromEntries(opponentView(a.id,enemies,null,opts).map(m=>[m.id,{relation:m.majorPositive?.length&&!m.majorNegative?.length?'advantage':m.majorNegative?.length&&!m.majorPositive?.length?'disadvantage':'unknown',conflict:false}]))]));
 const viability=Viability.evaluateViability(candidate,after,enemies,{map:opts.map,matchups,mateEvidence:mateMechanics});
 const beforeViability=Viability.evaluateViability(cur.id,allies,enemies,{map:opts.map,matchups:currentMatchups,mateEvidence:mateMechanics});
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
 const betterPairs=[],worsePairs=[],newTargets=[],lostTargets=[];
 for(const m of matchups){
  const b=currentPairs.get(m.id);if(!b)continue;
  const oldDown=b.marker.includes('down'),newDown=m.marker.includes('down');
  const oldClearUp=!!b.majorPositive?.length&&!oldDown,newClearUp=!!m.majorPositive?.length&&!newDown;
  if(oldDown&&newClearUp)betterPairs.push(m.name);
  else if(oldClearUp&&newDown)worsePairs.push(m.name);
  if(oldClearUp&&!newClearUp&&!rest.some(a=>mateMechanics[a.id]?.[m.id]?.relation==='advantage'))lostTargets.push(m.id);
  if(newClearUp&&!oldClearUp&&cards[m.id]&&
     !rest.some(a=>mateMechanics[a.id]?.[m.id]?.relation==='advantage'))newTargets.push(m.name);
 }
 if(betterPairs.length){
  const row={key:'personal:pair',label:'改善当前英雄的明确不利对位',priority:'important',origin:'personal',affected:betterPairs,from:'risk',to:'partial',reason:'候选对同一对手具备主要有利依据，而当前英雄存在主要劣势；并不等于已经解决全队所有威胁。'};
  improved.push(row);changes.push(row);
 }
 if(newTargets.length){
  const row={key:'personal:target-pressure',label:'新增针对尚未有效处理的敌人',priority:'important',origin:'target',affected:newTargets,from:'gap',to:'partial',reason:'候选具有明确可执行机制，且当前英雄与队友缺少相同主要处理办法；仍要看接近条件。'};
  improved.push(row);changes.push(row);
 }
 if(lostTargets.length){
  const endangered=rest.some(a=>a.role!=='tank'&&a.needs.includes('peel'));
  const critical=main(cur,'peel')&&defensiveControl(cur)&&endangered&&lostTargets.some(id=>cards[id]?.threats.includes('dive'))&&!rest.some(a=>main(a,'peel')&&defensiveControl(a));
  const row={key:'coordination:target-loss',label:'失去现有英雄明确的针对性限制',priority:critical?'critical':'important',origin:'coordination',affected:lostTargets.map(id=>cards[id]?.cn||id),from:'covered',to:'partial',reason:'失去原有清晰机制优势且队伍没有明确替代处理者；未知并非劣势，但不能当作等价保护。'};
  lost.push(row);changes.push(row);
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
 const enemyCards=enemies.map(id=>cards[id]).filter(Boolean);
 const enemyHeavyFire=enemyCards.filter(e=>e.role!=='support'&&e.threats.includes('burst')&&(e.primary.includes('pressure')||e.primary.includes('barrierBreak')||e.primary.includes('longPressure'))).length;
 const enemySustainCounters=enemyCards.filter(e=>e.role!=='support'&&(e.threats.includes('area')||e.threats.includes('control')||e.threats.includes('beam')||(e.threats.includes('burst')&&(e.primary.includes('pressure')||e.primary.includes('barrierBreak')||e.primary.includes('longPressure'))))).length;
 const enemyDiveCount=enemyCards.filter(e=>dive(e)).length;
 const enemyAuxAir=enemyCards.filter(e=>main(e,'antiAir')||e.reliableAux.includes('antiAir')||e.verified.includes('antiAir'));
 const enemyProvisionalAirRisk=enemyCards.some(e=>e.role!=='tank'&&e.status==='provisional');
 const enemyProvisionalSupport=enemyCards.some(e=>e.role==='support'&&e.status==='provisional');
 function executeOpportunity(key){
  if(key==='peel'){
   if(!route||openLane&&!reliable(next,'vertical')&&opts.map==='vertical')return null;
   return diveFollow&&remoteSupport?[]:['敌方保护不足，但仍需可达后排的路线、撤退和后续火力；单人切入仅作条件机会。'];
  }
  if(key==='rush'){
   if(openLane&&closeRange&&(!route||!coordinatedRush))return null;
   if(!coordinatedRush)return ['需要己方前线同步推进、可用加速或掩护，不能把自保控制当作主动推进。'];
  }
  if(key==='sustain'){
   if(openLane&&!reliable(next,'vertical'))return null;
   if(enemyHeavyFire>=2||enemySustainCounters>=2||enemyProvisionalSupport)return null;
   if(closeRange&&!route&&!coordinatedRush)return null;
   return ['无禁疗不等于无条件站桩，仍需避开高爆发集火与地形拉扯。'];
  }
  if(key==='air'){
   if(enemyProvisionalAirRisk||enemyAuxAir.length>=2)return null;
   return [enemyAuxAir.length?'敌方虽无主对空，但 '+enemyAuxAir.map(name).join('、')+' 具备辅助对空能力；仍需飞行路线、遮蔽与治疗。':'必须有可用飞行路线、遮蔽与队友治疗，不能只凭敌方缺对空。'];
  }
  if(key==='barrier'){
   if(enemyDiveCount>=2)return null;
   if(closeRange&&openLane&&!route&&!coordinatedRush)return null;
  }
  if(key==='intercept'&&closeRange&&openLane&&!route&&!coordinatedRush)return null;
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
 const hardUncertainty=before.unknownAllies>0||before.unknownEnemies>0||next.status==='provisional'||patchPending.length>0||evidence?.kind==='conflict';
 const criticalLoss=lost.some(x=>x.priority==='critical');
 const positiveContribution=x=>!x.marginal&&x.directness!=='alternative'&&x.priority!=='contextual'&&(x.origin!=='personal'||x.key==='personal:pair'||x.key==='personal:target-pressure')&&!(x.origin==='risk'&&x.from==='risk'&&x.to!=='covered');
 const nonTargetGain=improved.some(x=>positiveContribution(x)&&x.key!=='personal:target-pressure');
 const onlyLateralTrade=!nonTargetGain&&newTargets.length>0&&lostTargets.length>=newTargets.length;
 const provisionalOnlyDemand=improved.filter(positiveContribution).every(x=>x.origin==='enemy'&&x.affected?.length&&x.affected.every(cn=>Object.values(cards).find(c=>c.cn===cn)?.status==='provisional'));
 const substantiveGain=improved.some(positiveContribution)&&!onlyLateralTrade;
 const strongGain=improved.some(x=>positiveContribution(x)&&(x.to==='covered'||x.origin==='target')&&x.origin!=='opportunity')&&!provisionalOnlyDemand;
 const onlyAvoidance=(!substantiveGain&&improved.some(x=>x.origin==='personal'||x.origin==='risk'))||onlyLateralTrade;
 if(opts.map==='long'&&cur.role==='tank'&&main(cur,'cover')&&!main(next,'cover')&&!rest.some(a=>main(a,'cover')))conditions.push('长枪线图换走 '+cur.cn+' 会失去持续前线枪线掩护。');
 const structuralCondition=conditions.some(s=>s.startsWith('可能失去我方唯一的')||s.startsWith('失去唯一主要能力')||s.startsWith('可能削弱原有')||s.startsWith('拆散原有的')||s.startsWith('换后成为双切入')||s.startsWith('换走 ')||s.startsWith('长枪线图换走 '));
 const viabilityWorse=viability.risks.some(r=>{const br=bRisk.get(r.key);return !br||riskRank[r.level]>riskRank[br.level]||r.enemies.some(n=>!br.enemies.includes(n));});
 let kind='hold';
 if(lost.length&&improved.length)kind='tradeoff';
 else if(lost.length&&!improved.length)kind=criticalLoss?'avoid':'tradeoff';
 else if(substantiveGain)kind=hardUncertainty||structuralCondition||viabilityWorse||!strongGain?'conditional':'candidate';
 else if(onlyAvoidance&&beforeViability.status==='blocked'&&viability.status!=='blocked'){kind='tradeoff';conditions.push('仅降低当前严重暴露，不表示找到有效战术；仅列避险备选，不能进入首选面板。');}
 else if((before.unknownAllies>0||before.unknownEnemies>0||next.status==='provisional')&&!onlyAvoidance)kind='unknown';
 const crossRoleHint=key=>{
  if(cur.role!=='support'&&['mainHeal','remoteHeal','closeHeal'].includes(key))return '（需辅助位配合）';
  if(cur.role==='support'&&['air','longLane','longCover'].includes(key))return '（需输出/坦克位配合）';
  if(cur.role==='tank'&&['air'].includes(key))return '（需输出位配合）';
  return '';
 };
 const unresolvedCritical=post.issues.filter(i=>i.priority==='critical'&&i.state!=='covered').map(i=>({key:i.key,label:i.label+crossRoleHint(i.key),rawLabel:i.label,state:i.state,affected:i.demand.slice(),why:i.reason}));
 const ownRoleUnresolvedCritical=unresolvedCritical.some(i=>!crossRoleHint(i.key));
 const unresolvedTeam=[...unresolvedCritical,...post.issues.filter(i=>i.priority==='important'&&i.state!=='covered'&&['longCover','stableFront','peel','remoteHeal','rush','sustain'].includes(i.key)).map(i=>({key:i.key,label:i.label+crossRoleHint(i.key),rawLabel:i.label,state:i.state,affected:i.demand.slice(),why:i.reason}))];
 if(ownRoleUnresolvedCritical&&kind==='candidate'){kind='conditional';conditions.push('仍有本职责可参与的重要威胁未解决，请结合站位或另一方向补足。');}
 else if(unresolvedCritical.length&&kind==='candidate'){conditions.push('仍有其他职责需配合补足的重要威胁，请留意下方未解决提示。');}
 if(patchPending.length&&kind==='candidate')kind='conditional';
 if(evidence?.kind==='conflict'){if(kind==='candidate')kind='conditional';conditions.push('已有对位数据来源有冲突，需人工复核。');}
 if(evidence?.risks?.length){conditions.push('现有引擎提示风险：'+evidence.risks.join('；'));}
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
 else if(viability.status==='conditional'){if(kind==='candidate'&&viabilityWorse)kind='conditional';conditions.push(...viability.risks.map(x=>x.reason+'（'+x.enemies.join('、')+'）'));}
 return {candidate,current:cur.id,currentName:cur.cn,candidateName:next.cn,kind,improved,lost,matchups,viability,plan:{before:priorPlan,after:nextPlan},onlyAvoidance,beforeViability,capabilityNote:next.note,conditions:uniq(conditions),unresolvedCritical,unresolvedTeam,changes,before,after:post,enemyBefore,enemyAfter,map:opts.map||'unknown',
  evidence,text:({candidate:'改善整队关键需求且未发现功能代价，可尝试；非实测胜率。',conditional:'可能改善阵容，存在未确认能力或打法代价；仅条件推荐。',tradeoff:'同时有收益或潜在代价，需根据实际战况决定。',avoid:'会扩大关键阵容缺口，不宜作为默认换人。',unknown:'已识别信息不足，不给强制换人结论。',hold:'未发现值得强制换人的阵容改善。'})[kind]};
}
/* 按需要解决的战术目标挑选不同方向，不把前三名当成三个相似高分英雄。
 * 每个方向最多一个首选；同方向的其他英雄放在其备选里。不足三个不凑数。
 */
const DIRECTION={
 air:['air','airAssist','airExposure','airRange'],
 frontline:['longCover','stableFront'],
 protection:['peel','burstSave'],
 antiRush:['rush'],
 pressure:['longLane','approach','shortAccess'],
 engage:['diveSupport','highground','speed'],
 mitigation:['barrier','intercept','interceptExposure'],
 sustain:['antiheal','sustain'],
 healing:['mainHeal','remoteHeal','closeHeal']
};
const DIRECTION_CN={frontline:'补足能承受压力的前线',target:'攻击敌方尚未被有效限制的核心',personal:'规避当前英雄的不利对位与叠加风险',enemyAir:'利用敌方对空缺口',enemyBackline:'利用敌方保护缺口',enemyRange:'利用敌方枪线弱点',enemyDefense:'利用敌方防御应对缺口',enemySustain:'利用敌方续航应对缺口',air:'处理空中压力',protection:'保护后排与反突进',antiRush:'阻断正面推进与区域控制',pressure:'处理远程枪线与有效射程',engage:'切入、高台和转点',mitigation:'应对敌方防御机制',sustain:'处理禁疗与敌方续航',healing:'补齐我方治疗覆盖'};
const EXPLOIT_DIR={air:'enemyAir',peel:'enemyBackline',approach:'enemyRange',longLane:'enemyRange',barrier:'enemyDefense',intercept:'enemyDefense',rush:'enemyBackline',sustain:'enemySustain'};
const directionOf=key=>key==='personal:target-pressure'?'target':key.startsWith('personal:')?'personal':key.startsWith('exploit:')?EXPLOIT_DIR[key.split(':')[1]]:Object.keys(DIRECTION).find(dir=>DIRECTION[dir].includes(key));
function diverseDirections(rows,limit=3){
 const acceptableTradeoff=r=>r.kind==='tradeoff'&&r.viability?.status!=='blocked'&&r.improved.some(x=>!x.marginal&&x.priority!=='contextual')&&!r.lost.some(x=>x.priority==='critical');
 // 识别当前职责是否有候选能直接解决已存在的 critical 团队核心缺口
 const baseIssues=rows[0]?.before?.issues||[];
 const openCriticalKeys=new Set(baseIssues.filter(i=>i.priority==='critical'&&i.state!=='covered').map(i=>i.key));
 const solvesOpenCritical=r=>r.improved.some(x=>openCriticalKeys.has(x.key)&&x.directness!=='alternative');
 const solvableCritical=new Set();
 for(const r of rows){
  if(r.viability?.status==='blocked'||r.kind==='avoid'||r.kind==='invalid')continue;
  for(const x of r.improved){if(openCriticalKeys.has(x.key)&&x.directness!=='alternative')solvableCritical.add(x.key);}
 }
 const majorDownCount=r=>(r.matchups||[]).filter(m=>m.majorNegative?.length).length;
 const hitsOpenCriticalThreat=r=>{
  const criticalEnemies=new Set(baseIssues.filter(i=>solvableCritical.has(i.key)).flatMap(i=>i.demand||[]));
  return (r.matchups||[]).some(m=>m.majorNegative?.length&&criticalEnemies.has(m.name));
 };
 // 高风险权衡可以留在详情，但不可把新增不可补偿的叠加暴露或双红标局部收益作为首选。
 const mainTradeoff=r=>acceptableTradeoff(r)&&!r.onlyAvoidance&&!r.viability?.risks.some(x=>x.key==='major-overlap'&&!x.compensation.covered&&r.lost.some(l=>l.key==='personal:major-overlap'||l.key==='personal:pair-loss'));
 const active=rows.filter(r=>{
  if(!(r.kind==='candidate'||r.kind==='conditional'||mainTradeoff(r)))return false;
  // 若换入后吃 2+ 个主要不利对位（双红标）且未解决关键核心缺口，不进入主方向
  if(majorDownCount(r)>=2&&!solvesOpenCritical(r))return false;
  // 若本职责能处理致命核心缺口，而该候选不解决任何核心缺口、反而对核心威胁吃红标，退出主方向
  if(solvableCritical.size>0&&!solvesOpenCritical(r)&&hitsOpenCriticalThreat(r))return false;
  return true;
 });
 const pairs=[];
 const candidateDirection=(r,key)=>{
  const c=cards[r.candidate];
  if(c?.role==='tank'&&r.improved.some(i=>i.key==='longCover'||i.key==='stableFront')&&(key.startsWith('personal:')||key==='interceptExposure'))return 'frontline';
  if(c&&dive(c)&&r.improved.some(i=>i.key==='personal:pair'||i.key==='personal:target-pressure')&&key.startsWith('personal:'))return 'engage';
  return directionOf(key);
 };
 for(const [index,r] of active.entries()){
  const seen=new Set();
  for(const change of r.improved){
   const dir=candidateDirection(r,change.key);
   if(!dir||seen.has(dir)||change.priority==='contextual'||change.marginal)continue;
   seen.add(dir);
   const reasons=r.improved.filter(x=>candidateDirection(r,x.key)===dir&&!x.marginal);
   if(!reasons.length)continue;
   const critical=reasons.some(x=>x.priority==='critical');
   const solvesCore=reasons.some(x=>solvableCritical.has(x.key)&&x.directness!=='alternative');
   const isOpp=reasons.every(x=>x.origin==='opportunity');
   const complete=reasons.some(x=>x.to==='covered'||x.from==='risk');
   pairs.push({dir,r,index,critical,solvesCore,isOpp,complete,reasons});
  }
 }
 const kindPriority={candidate:0,conditional:1,tradeoff:2};
 const specificity=p=>p.dir==='personal'?2:p.dir==='target'?1:0;
 const actualCover=p=>p.r.improved.some(g=>g.key==='longCover')&&cards[p.r.candidate]?.primary.includes('cover')?1:0;
 const severeRisk=p=>p.r.viability?.risks?.some(x=>x.severeExposure)?1:0;
 const mapFit=p=>{
  const c=cards[p.r.candidate];if(!c||!p.r.map||p.r.map==='unknown')return 0;
  if(p.r.map==='vertical')return (main(c,'vertical')||air(c)||['mid-long','long'].includes(c.range))?1:(short(c)?-1:0);
  if(p.r.map==='long')return (['long','mid-long'].includes(c.range)||main(c,'cover')||(!short(c)&&main(c,'barrier'))||main(c,'remoteHeal'))?1:(short(c)&&!dive(c)&&!main(c,'vertical')?-1:0);
  if(p.r.map==='close')return (short(c)||c.styles[0]==='rush'||main(c,'area')||main(c,'closeHeal'))?1:(c.range==='long'&&c.needs.includes('peel')&&!canRetreat(c)?-1:0);
  return 0;
 };
 const costCount=p=>p.r.lost.length+majorDownCount(p.r);
 const coreCount=p=>p.r.improved.filter(x=>!x.marginal&&solvableCritical.has(x.key)&&x.directness!=='alternative').length;
 const order=(a,b)=>Number(b.solvesCore)-Number(a.solvesCore)||coreCount(b)-coreCount(a)||Number(b.critical)-Number(a.critical)||Number(a.isOpp)-Number(b.isOpp)||severeRisk(a)-severeRisk(b)||kindPriority[a.r.kind]-kindPriority[b.r.kind]||costCount(a)-costCount(b)||mapFit(b)-mapFit(a)||Number(b.complete)-Number(a.complete)||actualCover(b)-actualCover(a)||specificity(a)-specificity(b)||a.index-b.index;
 pairs.sort(order);
 // 区分实际动作，不把“减少个人暴露”和“补枪线”这类相同动作包装成两个方向。
 const tacticalSignature=r=>{
  const c=cards[r.candidate],g=r.improved.filter(i=>i.priority!=='contextual'&&!i.marginal).map(i=>i.key);
  if(!c)return null;
  if(c.role==='tank'&&g.some(k=>['longCover','stableFront'].includes(k)))return {style:'front-hold',keys:g.filter(k=>!k.startsWith('personal:')&&k!=='interceptExposure')};
  if(c.role==='damage'&&g.includes('air')&&c.primary.includes('antiAir'))return {style:'anti-air-hitscan',keys:g.filter(k=>!k.startsWith('personal:'))};
  if(c.threats.includes('air'))return {style:'air',keys:g.filter(k=>!k.startsWith('personal:')||k==='personal:target-pressure')};
  if(c.role==='damage'&&c.styles[0]==='poke'&&['mid-long','long'].includes(c.range)&&c.primary.includes('longPressure')&&!c.threats.includes('air'))
   return {style:'long-poke',keys:g.filter(k=>!k.startsWith('personal:')||k==='personal:target-pressure')};
  if(c.role!=='support'&&c.styles[0]==='dive'&&c.primary.includes('engage')&&!c.threats.includes('air'))
   return {style:'dive',keys:g.filter(k=>!k.startsWith('personal:')||k==='personal:target-pressure')};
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
  // 若已有方向解决了致命核心缺口，不把不解决核心缺口的非关键/局部收益强行凑满3个位置
  if(solvableCritical.size>0&&selected.some(q=>q.solvesCore)&&!p.solvesCore&&!p.critical)continue;
  usedDir.add(p.dir);usedHero.add(p.r.candidate);selected.push(p);
  out.push({direction:p.dir,title:DIRECTION_CN[p.dir],priority:p.critical?'critical':'important',
   hero:p.r.candidate,heroName:p.r.candidateName,kind:p.r.kind,reason:p.reasons.map(x=>x.label),
   gains:p.r.improved.map(x=>x.label),effects:p.r.improved.map(x=>({label:x.label,affected:x.affected||[],origin:x.origin,reason:x.reason})),abilityNote:p.r.capabilityNote||'',matchups:p.r.matchups||[],disadvantages:(p.r.matchups||[]).filter(x=>x.negative.length).map(x=>({enemy:x.name,reasons:x.negative})),evidenceTargets:(p.r.evidence?.targets||[]).map(id=>cards[id]?.cn||id),costs:p.r.lost.map(x=>x.label),remaining:(p.r.unresolvedTeam||p.r.unresolvedCritical||[]).map(x=>({label:x.label,state:x.state})),conditions:p.r.conditions,
   viability:p.r.viability,evidence:p.r.evidence?.kind||'unknown',alternatives:[]});
  if(out.length>=limit)break;
 }
 // 只有在方向已经确定后才列同方向替代；备选必须真正改善同一方向的核心需求，且属于同一战术生态位，绝不跨打法串台。
 const archetype=(c,dir)=>{
  if(!c)return 'unknown';
  if(c.role==='tank')return dive(c)?'dive-tank':short(c)?'close-front-tank':'ranged-front-tank';
  if(c.role==='damage'){
   if(air(c))return 'air-dps';
   if(dive(c))return 'dive-dps';
   if(main(c,'antiAir')||main(c,'longPressure'))return 'poke-hitscan-dps';
   return 'brawl-area-dps';
  }
  if(dir==='sustain'&&main(c,'cleanse'))return 'cleanse-support';
  if(c.healing&&['close','close-mid'].includes(c.healing.reach))return 'close-support';
  if(main(c,'mainHeal'))return 'remote-main-support';
  return 'utility-remote-support';
 };
 const alternativeUsed=new Set();
 for(const [i,d] of out.entries()){
  const added=new Set();
  const leadKeys=new Set(selected[i].reasons.map(x=>x.key));
  const leadType=archetype(cards[d.hero],d.direction);
  d.alternatives=pairs.filter(p=>p.dir===d.direction&&p.reasons.some(x=>leadKeys.has(x.key))&&archetype(cards[p.r.candidate],d.direction)===leadType&&!usedHero.has(p.r.candidate)&&!alternativeUsed.has(p.r.candidate))
    .filter(p=>!added.has(p.r.candidate)&&added.add(p.r.candidate)).slice(0,2).map(p=>{
     alternativeUsed.add(p.r.candidate);
     return {hero:p.r.candidate,heroName:p.r.candidateName,kind:p.r.kind,conditions:p.r.conditions};
    });
 }
 const tradeoffs=rows.filter(r=>acceptableTradeoff(r)&&!usedHero.has(r.candidate)&&!alternativeUsed.has(r.candidate)).slice(0,3).map(r=>({
  hero:r.candidate,heroName:r.candidateName,kind:'tradeoff',gains:r.improved.map(x=>x.label),costs:r.lost.map(x=>x.label),remaining:(r.unresolvedTeam||r.unresolvedCritical||[]).map(x=>({label:x.label,state:x.state})),conditions:r.conditions
 }));
 const blocked=rows.filter(r=>r.viability?.status==='blocked'&&r.improved.some(i=>!i.marginal&&i.priority!=='contextual')).slice(0,3).map(r=>({hero:r.candidate,heroName:r.candidateName,risks:r.viability.risks.filter(x=>x.level==='blocked'),gains:r.improved.map(x=>x.label)}));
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
 const bestGain=r=>Math.min(3,...r.improved.filter(x=>!x.marginal).map(x=>sev[x.priority]??3));
 // 团队需求改善数量（不含纯个人避险/局部机会），优先把同时解决多项团队需求的英雄排在前面
 const teamGainScore=r=>r.improved.filter(x=>!x.marginal&&(x.origin==='enemy'||x.origin==='ally')).reduce((s,x)=>s+(x.priority==='critical'?3:x.priority==='important'?2:0),0);
 const evidenceRank=r=>({supported:0,mixed:1,unknown:2,conflict:3})[r.evidence?.kind||'unknown']??2;
 // 旧统计只在定性战术组、关键收益、团队收益覆盖和证据等级相同后排序；它不能把风险候选提为首选。
 const score=id=>Number.isFinite(statScore[id])?statScore[id]:null;
 const severeExposure=r=>r.viability?.risks?.some(x=>x.severeExposure)?1:0;
 rows.sort((a,b)=>{
  let r=group[a.kind]-group[b.kind]||bestGain(a)-bestGain(b)||severeExposure(a)-severeExposure(b)||teamGainScore(b)-teamGainScore(a)||evidenceRank(a)-evidenceRank(b);
  if(r)return r;
  const x=score(a.candidate),y=score(b.candidate);
  if(x!==null&&y!==null&&x!==y)return y-x;
  return a.candidate.localeCompare(b.candidate);
 });
 const diversity=diverseDirections(rows);
 const decision=diversity.directions.some(r=>r.kind==='candidate')?'consider':diversity.directions.length?'review':rows.every(r=>r.kind==='unknown')?'unknown':'hold';
 const patchReview=uniq([...allies,...enemies].filter(id=>cards[id]).flatMap(id=>pendingPatch(cards[id],opts).map(p=>cards[id].cn+' '+p.date+' '+p.mode)));
 const base=rows[0]?.before||assess(allies,enemies,opts);
 const ownDuties=base.issues.filter(i=>i.priority!=='contextual'&&i.origin!=='risk'&&(i.primary.includes(cur.cn)||i.reliableAssist?.includes(cur.cn))).map(i=>i.label);
 const currentMatchups=opponentView(cur.id,enemies,opts.currentEvidence,opts);
 const holdReasons=uniq([...ownDuties.map(s=>'当前英雄参与处理：'+s),...currentMatchups.filter(m=>m.majorPositive?.length).map(m=>'保留对'+m.name+'的明确机制优势')]);
 if(!holdReasons.length){
  if(cur.status==='provisional')holdReasons.push(decision==='hold'?'当前英雄部分机制尚在核对中，暂不建议盲目换人':'当前英雄部分机制尚在核对中，换人前请结合实战确认');
  else if(decision==='hold')holdReasons.push('当前阵容未发现必须由本位置强制替换的短板，保留 '+cur.cn+'（'+cur.primary.slice(0,2).map(k=>labels[k]||k).join('、')+'）');
  else holdReasons.push('当前 '+cur.cn+' 提供基础'+cur.primary.slice(0,2).map(k=>labels[k]||k).join('、')+'，但下方方向能更直接补齐当前短板');
 }
 const crossRoleHint=key=>{
  if(cur.role!=='support'&&['mainHeal','remoteHeal','closeHeal'].includes(key))return '（需辅助位配合）';
  if(cur.role==='support'&&['air','longLane','longCover'].includes(key))return '（需输出/坦克位配合）';
  if(cur.role==='tank'&&['air'].includes(key))return '（需输出位配合）';
  return '';
 };
 const teamCriticalRisks=base.issues.filter(i=>i.priority==='critical'&&i.state!=='covered').map(i=>'团队核心缺口：'+i.label+crossRoleHint(i.key)+'（'+i.reason+'）');
 const currentRisk=uniq([...(rows[0]?.beforeViability?.risks||[]).map(r=>r.reason+'（'+r.enemies.join('、')+'）'),...teamCriticalRisks]);
 return {status:'ok',decision,rows,...diversity,patchReview,current:{hero:cur.id,heroName:cur.cn,matchups:currentMatchups,holdReasons,currentRisk},text:({consider:'有明确整队功能改善，可优先尝试。',review:'有条件候选，先确认战术能否执行。',unknown:'信息不足，维持当前选择或按手感。',hold:'未找到低风险、有明确整队改善的换人，不强制换人。'})[decision]};
}
if(typeof module!=='undefined')module.exports={assess,compare,rankCandidates,diverseDirections,opponentView,cards};
if(typeof window!=='undefined')window.OWPickTacticalAlpha={assess,compare,rankCandidates,diverseDirections,opponentView,cards};
