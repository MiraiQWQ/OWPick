/* 3.0.0-alpha · 候选可执行性评估。
 * 不按某个英雄对某个英雄写分数。按能力、职责、暴露方式和队友能否补足，检查多威胁叠加。
 */
'use strict';
const CC=typeof module!=='undefined'?require('./hero-capabilities.js'):window.OWPickCapabilityCards;
const C=CC.cards;
const has=(c,k)=>c.primary.includes(k)||c.assist.includes(k),main=(c,k)=>c.primary.includes(k);
const uniq=a=>[...new Set(a)];
function evaluateViability(candidate,allies,enemies,{map='unknown',matchups=[],mateEvidence={}}={}){
 const c=C[candidate];if(!c)return {status:'unknown',risks:[],text:'候选能力未知'};
 const own=allies.filter(id=>id&&id!==candidate).map(id=>C[id]).filter(Boolean);
 const e=enemies.map(id=>C[id]).filter(Boolean),byId=new Map(matchups.map(x=>[x.id,x]));
 const unknown=allies.some(id=>!C[id])||enemies.some(id=>!C[id]);
 const directRole=c.role!=='support';
 const close=['close','close-mid'].includes(c.range);
 const isFront=c.role==='tank'&&(c.styles[0]!=='dive'||main(c,'front'));
 const rushing=c.styles[0]==='rush';
 const shortFront=c.role!=='support'&&((close&&(isFront||rushing))||(isFront&&rushing&&c.range==='mid'));
 const dive=c.role!=='support'&&c.styles[0]==='dive';
 const air=c.threats.includes('air');
 const barrierReliant=main(c,'barrier')&&shortFront;
 const self=Array.isArray(c.selfDefense)?c.selfDefense:[];
 const defensive=k=>self.includes(k);
 const reliable=(a,k)=>a.status!=='provisional'&&main(a,k)||a.verified?.includes(k);
 const roles=own.filter(a=>a.role==='support');
 const supports=(keys)=>own.filter(a=>keys.some(k=>reliable(a,k))).map(a=>a.cn);
 const relevantPair=(a,foe)=>{
  const p=mateEvidence[a.id]?.[foe.id];
  if(p?.relation==='advantage'&&!p.conflict&&a.role!=='support'&&['pressure','longPressure','burst','area','barrierBreak','beamBypass','antiAir','disrupt','engage'].some(k=>main(a,k)))return true;
  // 具体功能可佐证队友可能承担此项压力，但不把辅助标签当成保证。
  if(foe.threats.includes('air')&&reliable(a,'antiAir')&&a.role!=='support')return true;
  if(foe.threats.includes('intercept')&&reliable(a,'beamBypass')&&a.role!=='support')return true;
  if(foe.threats.includes('barrier')&&reliable(a,'barrierBreak')&&a.role!=='support')return true;
  if(foe.threats.includes('dive')&&reliable(a,'peel'))return true;
  if(foe.threats.includes('antiheal')&&reliable(a,'cleanse'))return true;
  return false;
 };
 function compensation(foes,keys=[]){
  const byEnemy=foes.map(f=>({enemy:f.cn,responders:own.filter(a=>relevantPair(a,f)).map(a=>a.cn)}));
  // 同一个队友不能同时作为多名危险敌人的唯一解决者。
  const used=new Set();let independent=0;
  const sorted=byEnemy.slice().sort((a,b)=>a.responders.length-b.responders.length);
  for(const f of sorted){const r=f.responders.find(x=>!used.has(x));if(r){independent++;used.add(r);}}
  return {byEnemy,independent,tools:supports(keys),healing:roles.filter(a=>reliable(a,'mainHeal')).map(a=>a.cn),
    covered:foes.length>0&&independent===foes.length};
 }
 const risks=[];
 function add(key,level,foes,why,keys=[]){
  if(!foes.length)return;
  const f=[...new Map(foes.map(x=>[x.id,x])).values()];
  const help=compensation(f,keys);
  // 可靠的独立队友覆盖只能缓解，绝不直接消除风险；未知也不能把高风险候选提到首选。
  if(level==='blocked'&&help.covered&&help.healing.length&&help.tools.length)level='conditional';
  risks.push({key,level,enemies:f.map(x=>x.cn),reason:why,compensation:help,uncertain:unknown});
 }
 const pressure=e.filter(x=>x.role!=='support'&&x.threats.some(t=>['beam','rush','burst','sustain'].includes(t))&&(['close','close-mid','mid'].includes(x.range)||x.styles[0]==='rush'));
 const zone=e.filter(x=>x.threats.some(t=>['area','control'].includes(t))&&x.primary.some(k=>['area','disrupt','peel'].includes(k))&&x.role!=='support');
 const beamPressure=pressure.filter(x=>x.threats.includes('beam'));
 const zonePressure=uniq([...pressure,...zone]);
 // 正面短手既要承担伤害又要接近目标；屏障不能解决冰墙、持续区域控制与多角度夹击。
 // 比单独数红三角更重要的是这些威胁是否处于同一接触区域。
 if(zone.length&&pressure.length&&zonePressure.length>=2&&(shortFront||dive||isFront&&map==='close')){
  const protectedSelf=defensive('resistControl')||defensive('bubble')||defensive('escape')||defensive('briefInvuln');
  const hasRoute=defensive('escape')||main(c,'vertical')||(dive&&main(c,'engage'));
  const severe=shortFront&&!protectedSelf&&!hasRoute&&(zone.length>=2||beamPressure.length>=2||barrierReliant&&zone.length&&beamPressure.length);
  const why=severe?
   '必须在正面近距离接触多名持续压力与区域控制英雄。屏障/短时保护不能同时处理光束压力、分割与减速；不能只因避开原弱点就换人。':
   '正面接触时存在持续火力与控制叠加；有自保、位移或可改变交火距离的手段，但仍需队友协同。';
  add('stacked-contact',severe?'blocked':'conditional',zonePressure,why,['cleanse','speed','peel','remoteHeal']);
 }
 const divers=e.filter(x=>x.threats.includes('dive'));
 const primaryPeel=supports(['peel','burstSave']);
 if(c.role==='support'&&c.needs.includes('peel')&&divers.length>=2){
  const selfPeel=main(c,'peel')||main(c,'burstSave')||defensive('briefInvuln')||defensive('escape')||defensive('bubble');
  const needsRemoteTeam=own.some(a=>a.role!=='support'&&(a.threats.includes('air')||a.needs.includes('remoteSupport')||a.range==='long'));
  const otherRemoteMain=own.some(a=>a.role==='support'&&main(a,'remoteHeal')&&a.healing&&!['close','close-mid'].includes(a.healing.reach));
  const vitalRemote=main(c,'remoteHeal')&&c.healing&&!['close','close-mid'].includes(c.healing.reach)&&needsRemoteTeam&&!otherRemoteMain;
  // 队伍急需唯一远程覆盖时，不把远程主奶直接一刀切封杀导致只剩近距辅；保留为高风险条件选项。
  const dangerous=divers.length>=2&&!selfPeel&&!primaryPeel.length&&!vitalRemote;
  add('stacked-dive',dangerous?'blocked':'conditional',divers,
    dangerous?'多个切入目标容易同时到达后排；自身缺少可靠自保或队友主要保护，不能仅因治疗标签高就选为首选。':
    vitalRemote?'敌方多切入威胁大，但队伍分散/空中阵容仍需要远程治疗覆盖；需优先确认站位、掩体与队友保护冷却。':
    '多个切入方向会分散治疗和保护注意力，需要确认站位、保护冷却和逃生路线。',['peel','burstSave','cleanse']);
  if(vitalRemote&&!selfPeel&&risks.length)risks[risks.length-1].severeExposure=true;
 }
 // 当前英雄的自体恢复依赖对禁疗和前线伤害叠加敏感，不能仅检查队友有没有主治疗。
 const anti=e.filter(x=>main(x,'antiHeal')||x.threats.includes('antiheal'));
 if(c.recoveryReliance!=='none'&&anti.length){
  const closeThreats=pressure.filter(x=>x.threats.includes('burst')||x.threats.includes('beam')||x.threats.includes('rush')||x.threats.includes('sustain'));
  const threats=[...anti,...closeThreats,...zone];
  if(shortFront&&closeThreats.length){
   const escape=defensive('escape')||defensive('briefInvuln')||defensive('resistControl');
   const clean=supports(['cleanse']);
   const severe=c.recoveryReliance==='high'&&!escape&&!clean.length&&uniq(threats).length>=2;
   add('stacked-recovery',severe?'blocked':'conditional',threats,
    severe?'自身持续自疗是前线生存核心，同时遭遇禁疗与近身火力/控制，且队友无可靠净化。受到禁疗时继续交换伤害风险显著上升。':'自身恢复可能被禁疗打断，需确认净化、脱离和恢复技能窗口。',['cleanse','burstSave','peel','cover']);
  }else add('recovery-window','conditional',anti,'自身依赖自疗或命中续航；敌方禁疗会使续航窗口失效，需确认躲避/净化和撤退条件。',['cleanse','burstSave','mobility']);
 }
 const enemyAntiAir=e.filter(x=>main(x,'antiAir')&&x.status!=='provisional');
 if(air&&enemyAntiAir.length>=2){
  const enoughShelter=supports(['cover','barrier']).length&&supports(['remoteHeal']).length;
  add('stacked-air',map==='long'&&!enoughShelter?'blocked':'conditional',enemyAntiAir,
   '多个可靠远程对空会同时限制空中活动；高空火力优势不能抵消持续暴露，需确认掩护和队友压力。',['cover','remoteHeal','longPressure']);
 }
 const majorDown=e.filter(x=>{
  const m=byId.get(x.id);if(!m?.majorNegative?.length)return false;
  // 职责与接触距离决定对位是否真正影响自己的核心任务。
  if(c.role==='tank')return x.role==='tank'||x.threats.some(t=>['beam','control','area','antiheal','rush','dive','burst'].includes(t));
  if(c.role==='support')return x.threats.some(t=>['dive','poke','air','control','burst'].includes(t));
  return x.role!=='support'||x.threats.some(t=>['control','antiheal','dive'].includes(t));
 });
 if(majorDown.length>=2){
  const help=compensation(majorDown,['peel','cover','cleanse']);
  const sameGroup=majorDown.every(x=>zonePressure.includes(x));
  const serious=shortFront&&sameGroup&&!defensive('bubble')&&!defensive('resistControl')&&!defensive('escape')&&!help.covered;
  add('major-overlap',serious?'blocked':'conditional',majorDown,
    '多个主要不利对位会集中影响自身核心任务。必须查看队友能否分别处理，而非用一个正面优势抵消所有劣势。',['peel','cover','cleanse']);
 }
 const status=risks.some(x=>x.level==='blocked')?'blocked':risks.length?'conditional':'clear';
 return {status,risks,unknown,profile:{shortFront,isFront,dive,air,barrierReliant},text:status==='blocked'?'战术可行性不足：不进入首选方向':status==='conditional'?'有叠加风险：需队伍补偿和实际站位确认':'未发现明确叠加风险（非胜率保证）'};
}
if(typeof module!=='undefined')module.exports={evaluateViability};
if(typeof window!=='undefined')window.OWPickTacticalViability={evaluateViability};
