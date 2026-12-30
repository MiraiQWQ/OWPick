/* 五英雄能力模型实验。故意独立于正式推荐，不读游戏内存、不联网。
 * 原创战术分类；事实参照官方技能描述与 OW Companion 的武器/治疗数据。
 * 许可及出处详见 README.md。strong / assist / none 是人工审查的功能分类，
 * 不是胜率、伤害排名，也不是训练所得权重。未知英雄永远不能当作无能力。
 */
'use strict';
const cards = Object.freeze({
  winston: {cn:'温斯顿',role:'tank',range:'近',attack:'近距电击／远程充能',plan:['突进','高台接近'],
    threats:['dive'], vulnerabilities:[], provides:{front:'strong',pokeCover:'strong',peel:'assist',airAnswer:'assist',rangedHeal:'none',localHeal:'none',speed:'none'},
    note:'跳入后用屏障隔绝远程火力；充能射击与跳跃可骚扰空中目标，但不当作持续压空。'},
  ashe: {cn:'艾什',role:'damage',range:'远',attack:'直射步枪',plan:['远程消耗','高台枪线'],
    threats:['poke'],vulnerabilities:['dive'],provides:{airAnswer:'strong',pokeCover:'none',peel:'assist',front:'none',rangedHeal:'none',localHeal:'none',speed:'none'},
    note:'开镜有效射程较远；短筒可应急自保，不等于稳定保护队友。'},
  pharah: {cn:'法老之鹰',role:'damage',range:'中远',attack:'火箭弹道',plan:['空中角度','地面区域压制'],
    threats:['air','poke'],vulnerabilities:['airAnswer'],provides:{airAnswer:'none',pokeCover:'none',peel:'assist',front:'none',rangedHeal:'none',localHeal:'none',speed:'none'},
    note:'持续飞行带来垂直压力；火箭能打空中目标但不当作可靠持续对空，遇远程直射需谨慎。'},
  ana: {cn:'安娜',role:'support',range:'远',attack:'非开镜弹道／开镜直射',plan:['远程单体续航','禁疗','睡眠控制'],
    threats:[],vulnerabilities:['dive'],provides:{rangedHeal:'strong',localHeal:'assist',peel:'assist',airAnswer:'assist',front:'none',pokeCover:'none',speed:'none'},
    note:'能远程稳定治疗，睡眠可条件性防突；开镜可帮助对空，但不能假定一直放弃治疗对空。'},
  lucio: {cn:'卢西奥',role:'support',range:'近',attack:'弹道',plan:['近身范围支援','加速','击退保护'],
    threats:[],vulnerabilities:[],provides:{localHeal:'strong',rangedHeal:'none',speed:'strong',peel:'strong',airAnswer:'none',front:'none',pokeCover:'none'},
    note:'适合队友聚集和转点突进；治疗覆盖随距离与站位改变，不能替代稳定远程主治疗。'}
});
const cap=(card,key)=>card?.provides[key]||'none';
const known=ids=>ids.map(id=>cards[id]).filter(Boolean);
function assess(allies,enemies,{map='unknown'}={}){
  // Array inputs may include unmodeled heroes or blank slots. They are not negatives.
  const a=known(allies),e=known(enemies);
  const unknownA=allies.length-a.length,unknownE=enemies.length-e.length;
  const A=t=>a.filter(x=>x.threats.includes(t)),E=t=>e.filter(x=>x.threats.includes(t));
  const vulnerability=t=>a.filter(x=>x.vulnerabilities.includes(t));
  const support=key=>({main:a.filter(x=>cap(x,key)==='strong').map(x=>x.cn),assist:a.filter(x=>cap(x,key)==='assist').map(x=>x.cn)});
  const issues=[];
  function need(key,label,demand,supply,covered,reason){
    // Partial roster can show known contributions, never assert a hard gap.
    const state=covered?'covered':unknownA||unknownE?'uncertain':'gap';
    issues.push({key,label,state,demand:demand.map(x=>x.cn),...supply,reason});
  }
  const flyers=E('air');
  if(flyers.length){
    const s=support('airAnswer');
    need('air','空中压力',flyers,s,s.main.length>0&& (flyers.length===1||s.main.length>=2||s.assist.length>0),
      '优先保证有可靠的远程对空；已有主力时辅助对空和保护也有价值，不要求人人换直射。');
  }
  const divers=E('dive'),fragile=vulnerability('dive');
  if(divers.length&&fragile.length){
    const s=support('peel');
    need('peel','切入及后排保护',divers,s,s.main.length>0||(s.assist.length>=2&&fragile.length===1),
     '敌方有切入能力且我方存在易被切的长枪或支援。保命、保护、击退均可能缓解，但是否跟得上需看实际站位。');
  }
  const spread=a.filter(x=>x.range==='远'||x.threats.includes('air')||x.threats.includes('dive'));
  if(spread.length>=2&&a.some(x=>x.role==='support')){
    const s=support('rangedHeal');
    need('rangedHeal','分散阵容的持续治疗',spread,s,s.main.length>0,
      '枪线、高台、空中及切入会拉开距离，范围光环不能自然覆盖所有队友。');
  }
  const enemyPoke=E('poke');
  if(enemyPoke.length&&A('dive').length){
    const s=support('pokeCover');
    need('approach','接近远程火力',enemyPoke,s,s.main.length>0,
      '突进需要进入有效射程的手段或掩护；纵向接近有价值，但不代表必然能切死。');
  }
  const ownAir=A('air');
  if(ownAir.length){
    const anti=e.filter(x=>cap(x,'airAnswer')==='strong');
    if(anti.length) issues.push({key:'airExposure',label:'空中英雄受到直射威胁',state:'risk',demand:anti.map(x=>x.cn),main:[],assist:[],reason:'能飞不意味着安全；对面已识别出可靠远程直射，是否有掩护和队友配合需确认。'});
  }
  const alliedSpeed=support('speed');
  if(A('dive').length&&alliedSpeed.main.length) issues.push({key:'speed',label:'进场／撤退配合',state:'covered',demand:A('dive').map(x=>x.cn),...alliedSpeed,reason:'加速能帮助转点和撤退，不意味着可以直接解决所有远距离突进问题。'});
  const mapNote=map==='close'?'近距离区域可提高近身英雄的可执行性，不视为固定英雄禁用。':map==='long'?'长枪线提高远程威胁，但高台与遮蔽决定是否可安全接近。':'不假设当前地图具体枪线和站位。';
  return {knownAllies:a.length,knownEnemies:e.length,unknownAllies:unknownA,unknownEnemies:unknownE,issues,mapNote,
    scope:unknownA||unknownE?'仅对已建模英雄给条件参考，未知英雄可能改变结论。':'该能力模型仅描述阵容倾向，不判断实时打法或胜率。'};
}
function compare(allies,enemies,slot,candidate,opts={}){
  if(!Number.isInteger(slot)||slot<0||slot>=allies.length)throw Error('无效的自己位置');
  const current=cards[allies[slot]],next=cards[candidate];
  if(!current||!next)return {kind:'unknown',text:'当前或候选英雄尚未建模。'};
  if(current.role!==next.role)return {kind:'invalid',text:'原型只比较同职责换人。'};
  if(allies.some((id,i)=>i!==slot&&id===candidate))return {kind:'invalid',text:'队友已使用候选英雄。'};
  const afterAllies=allies.slice();afterAllies[slot]=candidate;
  const before=assess(allies,enemies,opts),after=assess(afterAllies,enemies,opts);
  const pre=new Map(before.issues.map(x=>[x.key,x])),post=new Map(after.issues.map(x=>[x.key,x]));
  const improved=[],lost=[],conditions=[];
  for(const k of new Set([...pre.keys(),...post.keys()])){
    const b=pre.get(k),a=post.get(k),label=(a||b).label;
    if(b&&['gap','uncertain'].includes(b.state)&&a?.state==='covered')improved.push(label);
    if(b?.state==='risk'&&a?.state!=='risk')improved.push(label+'解除');
    if(b?.state==='covered'&&a&&['gap','uncertain'].includes(a.state))lost.push(label);
    if(a?.state==='gap'&& !b)lost.push(label);
    if(a?.state==='risk'&&b?.state!=='risk')lost.push(label);
    if(a?.state==='uncertain'||b?.state==='uncertain')conditions.push(label+'可能受未知英雄影响');
    if(b?.state==='covered'&&!a&&k==='speed')lost.push(label);
    // A swap can add a new answer even when teammates already cover the same need.
    // That contribution is recorded but is not itself a reason to force a swap.
  }
  let kind='hold';
  if(improved.length&&!lost.length)kind='candidate';
  if(lost.length&&improved.length)kind='tradeoff';
  if(lost.length&&!improved.length)kind='avoid';
  if(before.unknownAllies||before.unknownEnemies)kind=kind==='hold'?'unknown':kind==='candidate'?'conditional':kind;
  return {kind,current:current.cn,candidate:next.cn,improved,lost,conditions:[...new Set(conditions)],before,after,
    text:({candidate:'改善已识别的阵容需求，可尝试（非硬克制）',conditional:'可能改善已识别需求，需确认未建模队友和对手',tradeoff:'有收益也有代价，需结合站位与其它英雄',avoid:'可能扩大已识别风险或丢失功能，不适合作为默认换人',unknown:'信息不足，不给强制换人结论',hold:'没有发现值得强制换人的阵容改善'})[kind]};
}
if(typeof module!=='undefined')module.exports={cards,assess,compare};
if(typeof window!=='undefined')window.OWPickTacticalPrototype={cards,assess,compare};
