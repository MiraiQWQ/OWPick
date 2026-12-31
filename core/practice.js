// 只读已算好的对位与按分排序的候选。功能标签只描述可做的事，不估计胜率或站位。
'use strict';
(function(){
const OW=window.OW, D=OW.data, {cfg}=OW.util;
const group=ids=>new Set(ids.split(' '));
const traits=window.OWPICK_PERK_TRAITS || {};
const dive=new Set(traits.dive?.heroes || []);
const close=new Set(traits.brawl?.heroes || []);
const distance=new Set(traits.poke?.heroes || []);
const air=group('pharah echo');
const antiAir=group('dva ashe widowmaker soldier-76 cassidy bastion sojourn echo ana baptiste illari juno');
const snipers=group('widowmaker ashe hanzo');
const rifleLine=group('widowmaker ashe hanzo sojourn soldier-76 freja');
const longFire=group('widowmaker ashe hanzo sojourn freja');
const reach=new Set([...longFire,...group('winston dva wrecking-ball doomfist genji sombra tracer echo')]);
const peel=group('dva zarya orisa roadhog cassidy mei torbjorn reaper brigitte lucio');
const groupHeal=group('moira baptiste juno');
const cleanse=group('kiriko');
const isolate=group('ana junker-queen mei');
const antiHeal=group('ana');
const selfHeal=group('mauga roadhog junker-queen');
const burst=group('bastion reaper junkrat pharah torbjorn');
const short=group('reaper mei symmetra venture tracer vendetta brigitte moira lucio reinhardt zarya winston');
const medium=group('mauga orisa ramattra junkrat torbjorn baptiste illari juno');
const longMaps=group('circuit-royal havana junkertown colosseo');
const heights=group('watchpoint-gibraltar dorado numbani route-66 hollywood paraiso eichenwalde blizzard-world');
const corners=group('kings-row lijiang-tower nepal ilios rialto shambali-monastery');
function terrain(id){
  const m=D.curMap();
  if(!m || cfg.mapConditions===false || cfg.mapOn===false) return '';
  let advice='';
  if(longMaps.has(m.id)){
    if(short.has(id)) advice='遇到长枪线，沿掩体绕近再接团';
    else if(medium.has(id)) advice='穿越长枪线先找掩体，避免在有效射程外对枪';
    else if(distance.has(id)) advice='可借长枪线拉开距离，留意侧路';
  }else if(heights.has(m.id)){
    if(dive.has(id)) advice='利用侧路接近高台，等队友跟上';
    else if(short.has(id)) advice='先确认上高台的路线，避免在低处对枪';
    else if(medium.has(id)) advice='先找能覆盖高台的中距离角度';
    else if(distance.has(id)) advice='可借高台开枪线，提前留好退路';
  }else if(corners.has(m.id)){
    if(short.has(id)) advice='利用拐角缩短交战距离';
    else if(medium.has(id)) advice='靠掩体控制中距离路口';
    else if(distance.has(id)) advice='过狭口先找退路，避免贴身交火';
  }
  return advice ? m.cn+' · '+advice : '';
}

function situations(ally,enemy,current){
  const count=(team,set)=>team.filter(id=>set.has(id)).length;
  const needs=[];
  const add=(name,skill,answer,targets=[])=>{
    // 只比较当前已有的最弱对位。没有直接目标的队伍功能仍按场景顺序判断。
    const worst=current.bad.find(p=>targets.includes(p.id));
    needs.push({name,skill,answer,targets,worst});
  };
  const flyers=enemy.filter(id=>air.has(id));
  const aerial=flyers.length>=2 || (flyers.length && enemy.includes('mercy'));
  if(aerial)
    add('双飞','对空',antiAir,flyers);
  const rifles=enemy.filter(id=>rifleLine.has(id));
  if((rifles.length>=2 && rifles.some(id=>snipers.has(id))) || (enemy.includes('widowmaker') && current.bad.some(p=>p.id==='widowmaker')))
    add('长枪','远射或切狙',reach,rifles);
  // 已构成空中火力组合时，不把同一名飞行输出再算成进场证据。
  const divers=enemy.filter(id=>dive.has(id) && !(air.has(id) && aerial));
  if(divers.length>=2 && divers.some(id=>D.H[id].role==='tank' || id==='tracer' || id==='genji'))
    add('突进','保后排',peel,divers);
  const tanks=ally.filter(id=>D.H[id].role==='tank');
  const stacked=count(tanks,close)>=2 || (tanks.some(id=>close.has(id)) && count(ally,close)>=3);
  const pressure=count(enemy,burst)>=2 || (count(enemy,burst) && count(enemy,close)>=2);
  if(stacked && (pressure || (count(tanks,close)>=2 && count(enemy,close)>=3))) add('前排承压','群疗',groupHeal);
  if(enemy.includes('ana') && (cleanse.has(current.h.id) || enemy.includes('junker-queen') || tanks.some(id=>selfHeal.has(id)) || (stacked && pressure)))
    add('禁疗','净化',cleanse);
  const sustain=enemy.filter(id=>selfHeal.has(id));
  if(sustain.length>=2 || (sustain.length && count(enemy,groupHeal)>=2))
    add('高续航','禁疗或分割',isolate,sustain);
  return needs.sort((a,b)=>(a.worst?.value || 0)-(b.worst?.value || 0) ||
    Number(!!b.targets.length)-Number(!!a.targets.length));
}

// 综合榜中的可用解法只标记一次。专项不单独触发换人，也不牺牲另一项关键功能。
function advise(result,ranked,allies,roleGap){
  const {current,enemies,rows}=result;
  if(!current || current.score==null) return;
  result.mapHint=terrain(current.h.id);
  const team=allies.filter(id=>D.H[id]);
  if(current.missing.length || team.length!==cfg.slots || new Set(team).size!==team.length || new Set(enemies).size!==enemies.length) return;
  const teammates=team.filter(id=>id!==current.h.id);
  const needs=situations(team,enemies,current);
  // 冰墙和终极技能能创造进攻窗口，不能替代安娜的常规禁疗。
  const keep=needs.map(({answer,skill})=>{
    if(answer===isolate && antiHeal.has(current.h.id)) return {answer:antiHeal,skill:'禁疗'};
    if(answer===isolate) return {answer,skill:current.h.id==='mei'?'分割':'禁疗'};
    return {answer,skill};
  }).filter(n=>n.answer.has(current.h.id) && !teammates.some(id=>n.answer.has(id)));
  const loss=r=>keep.filter(n=>!n.answer.has(r.h.id)).map(n=>n.skill);
  for(const r of rows){
    const lost=loss(r);
    if(lost.length) r.caution='换人前确认谁来'+lost.map(s=>s==='分割'?'分割前排':s).join('、');
  }
  if(rows[0]?.caution && result.level==='go'){
    result.level='consider';
    result.verdict='可以考虑换人，先确认队友能接替';
  }
  if(roleGap) return;
  // 只有一人能对付两名空中输出时，仍可为对空薄弱的队伍补第二人。
  for(const need of needs){
    const {answer,targets,skill,name,worst}=need;
    // 队友能隔断外部治疗，不代表已经能打断前排自疗。
    const coverage=teammates.filter(id=>answer===isolate ? antiHeal.has(id) : answer.has(id)).length;
    if(answer.has(current.h.id) || coverage>=(answer===antiAir && targets.length>=2 ? 2 : 1)) continue;
    // 同分附近可以用少量综合优势换能力。明显吃亏时才接受更大的取舍。
    const margin=worst ? 2 : 1;
    const fits=r=>answer.has(r.h.id) && !r.missing.length && !loss(r).length &&
      r.score>=current.score-margin && (!targets.length || r.good.some(p=>worst ? p.id===worst.id : targets.includes(p.id)));
    const visible=rows.find(fits);
    // 多人威胁优先覆盖更多目标，其次比较最吃亏的单项，综合榜本身不动。
    const hits=r=>r.good.filter(p=>targets.includes(p.id));
    const strength=r=>hits(r).find(p=>!worst || p.id===worst.id)?.value || 0;
    const pick=visible || ranked.filter(fits).sort((a,b)=>hits(b).length-hits(a).length || strength(b)-strength(a))[0];
    if(!pick) continue;
    let action=skill;
    if(answer===reach) action=longFire.has(pick.h.id)?'远射':'切狙';
    if(answer===isolate) action=pick.h.id==='mei'?'冰墙分割':pick.h.id==='ana'?'禁疗':'大招禁疗';
    const reason=name+(worst?'（'+D.H[worst.id].cn+'）':'')+' · '+(coverage?'加强':action==='保后排'?'':'补')+action+
      (pick.score<current.score?'，综合分较低':'');
    if(visible) visible.practice=reason;
    else result.special={...pick,reason};
    return;
  }
}
OW.practice={advise};
})();
