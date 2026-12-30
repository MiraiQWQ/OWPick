/* 2.1.0 → 3.0.0-alpha 证据桥接（仅用于离线实验）。
 * 不改旧的统计矩阵、分数、段位/地图、熟练度或用户配置。
 */
'use strict';
const Engine=typeof module!=='undefined'?require('./team-capability-engine.js'):window.OWPickTacticalAlpha;
// 已知地图的宽泛地形倾向，仅限参考；不推断攻守或当前点位。
const MAP_PROFILES=Object.freeze({havana:'long','circuit-royal':'long','watchpoint-gibraltar':'vertical'});
function mapContext(OW){const id=OW.data.curMap?.()?.id;const terrain=MAP_PROFILES[id]||'unknown';return {terrain,note:terrain==='unknown'?'未假设地图具体枪线或点位':'地图地形倾向参考，实际交火点位与攻守仍未知'};}
function oldEvidence(OW,row){
 const pairIds=Object.keys(row.evidenceBy||{});
 const targets=(row.targets||[]).slice(),negative=(row.negative||[]).slice();
 const conflicted=pairIds.filter(id=>{
  const p=row.partEvidence?.[id],r=row.reviews?.[id];
  return !!(p?.mismatch||p?.rawConflict||r?.conflict||r?.state==='split');
 });
 const stale=Object.keys(row.staleReasons||{});
 const byEnemy=Object.fromEntries(pairIds.map(id=>{
  const p=OW.review.pair(row.h.id,id),q=OW.review.pair(id,row.h.id),conflict=conflicted.includes(id)||stale.includes(id);
  const relation=conflict?'uncertain':p.clear?'advantage':q.clear?'disadvantage':'unknown';
  const direction=relation==='disadvantage'?q:p;
  const reason=direction.review?.reason||direction.me?.reason||direction.strength||'';
  return [id,{relation,reason,conflict}];
 }));
 // 冲突只要存在就标明，不能将候选所有数据作废，也不冒充已验证的胜率。
 const kind=conflicted.length?'conflict':
  (row.coverage??0)>=.5&&targets.length&&!negative.length&&!stale.length?'supported':
  (row.coverage??0)>0&&(targets.length||negative.length||row.positiveReviewed||row.positiveEvidence)?'mixed':'unknown';
 return {kind,byEnemy,coverage:row.coverage??0,confidence:row.confidence||'未知',targets,negative,conflicted,stale,
  mode:OW.cfg.slots,rankAdjusted:!!row.rankAdjusted,rankText:OW.data.rankText?.()||'全部',
  // 原值保留用于解释；单独的统计分、地图、版本和熟练度不是实际胜率。
  matchup:row.matchupScore,context:row.contextScore,stat:row.counter,experience:row.experience,mechanic:row.mechanic,
  map:row.mapSource?.source||'',version:row.st?.wr??null,familiarity:row.fb??0,risks:(row.risks||[]).map(r=>r.text)};
}
function evaluateCurrent(OW,{map}={}){
 const terrain=map===undefined?mapContext(OW):{terrain:map,note:'显式地图环境条件，非当前点位识别'};
 const R=OW.recommend,S=OW.session?.state;
 if(!S||!Number.isInteger(S.me)||S.me<0||!S.ally?.[S.me]?.hero)return {status:'unidentified',text:'未标出自己的英雄，保留现有开局/理论推荐。'};
 const ally=S.ally.map(x=>x.hero||''),enemy=S.enemy.map(x=>x.hero||'');
 const current=Engine.cards[ally[S.me]];
 if(!current)return {status:'unknown',text:'当前英雄缺少能力卡，保留 2.1.0 推荐。'};
 const ctx=R.recCtx(),legacyPlan=R.swapPlan(ctx);
 if(ctx.opening||!ctx.enemies.length)return {status:'opening',text:'开局继续使用现有地图/版本强势逻辑，能力卡不虚构敌方。'};
 if(legacyPlan?.over)return {status:'role-change',text:'6v6 跨职责换人尚未纳入 alpha，保留现有补位逻辑。'};
 const pool=OW.cfg.poolOnly?Array.from(OW.history.poolIds()):null;
 const wanted=Object.values(Engine.cards).filter(h=>h.role===current.role&&h.id!==current.id&&(!pool||pool.includes(h.id))&&!ally.some((id,i)=>i!==S.me&&id===h.id));
 const evidence={},statScore={};
 for(const h of wanted){
  // 旧引擎的真实 evalHero (同一份 rank/map/pool/context)，非虚构示例分数。
  if(!OW.data.H[h.id])continue;
  const r=R.evalHero(h.id,ctx);
  evidence[h.id]=oldEvidence(OW,r);
  if(Number.isFinite(r.score))statScore[h.id]=r.score;
 }
 const mateEvidence=Object.fromEntries(ally.filter(id=>id&&id!==current.id).map(id=>[id,Object.fromEntries(enemy.filter(Boolean).map(e=>{
  const p=OW.review.pair(id,e),q=OW.review.pair(e,id);const conflict=!!(p.ev?.mismatch||p.ev?.rawConflict||p.review?.conflict||p.staleReason);
  return [e,{relation:conflict?'unknown':p.clear?'advantage':q.clear?'disadvantage':'unknown',conflict}];
 }))]));
 const currentEvidence=oldEvidence(OW,R.evalHero(current.id,ctx));
 const result=Engine.rankCandidates(ally,enemy,S.me,{mode:OW.cfg.slots,map:terrain.terrain,pool,evidence,statScore,mateEvidence,currentEvidence});
 // 当整队能力基本等价，原有引擎有可靠的同职责换人依据时，保留一个条件性对位优化方向。
 const oldId=legacyPlan?.best?.h?.id, oldRow=result.rows?.find(r=>r.candidate===oldId), ev=evidence[oldId];
 if(result.status==='ok'&&result.directions.length<3&&legacyPlan?.kind==='go'&&oldRow?.kind==='hold'&&oldRow.viability?.status==='clear'&&!oldRow.conditions.length&&!(oldRow.unresolvedCritical||[]).length&&ev?.kind==='supported'&&!ev.risks.length&&!result.directions.some(d=>d.hero===oldId)){
  result.directions.push({direction:'matchup',title:'同功能的对位优化',priority:'important',hero:oldId,heroName:oldRow.candidateName,kind:'conditional',reason:['原有实测/经验对位支持换人'],gains:['保持整队功能，改善已核对的对位'],effects:[],abilityNote:oldRow.capabilityNote,matchups:oldRow.matchups,disadvantages:oldRow.matchups.filter(x=>x.negative.length).map(x=>({enemy:x.name,reasons:x.negative})),evidenceTargets:ev.targets.map(id=>OW.data.H[id]?.cn||id),costs:[],remaining:[],conditions:['旧版统计和经验只作同功能的条件性优化，不保证胜率。'],evidence:ev.kind,alternatives:[]});
  if(result.decision==='hold'){result.decision='review';result.text='旧对位证据支持同功能的条件性优化，不强制换人。';}
 }
 return {...result,terrain,evidence,statScore,legacy:{version:'2.1.0',recommended:legacyPlan?.best?.h?.id||null,kind:legacyPlan?.kind||'none'}};
}
const cache=new WeakMap();
function evaluateCached(OW,opts={}){
 const st=OW.session?.state;if(!st)return evaluateCurrent(OW,opts);
 const pool=OW.cfg.poolOnly?Array.from(OW.history.poolIds()):[];
 const fam=OW.history.famStats?.();
 const key=JSON.stringify([st.ally?.map(s=>s.hero||''),st.enemy?.map(s=>s.hero||''),st.me,st.clock==null?null:st.clock<=15,st.roleOverride,st.boardRoles,OW.cfg,pool,fam?.games,fam?.fam,opts]);
 const old=cache.get(OW),data=OW.data.DATA;
 if(old&&old.key===key&&old.data===data)return old.result;
 const result=evaluateCurrent(OW,opts);cache.set(OW,{key,data,result});return result;
}
function summary(result){
 if(!result||!['ok','empty'].includes(result.status))return null;
 return {decision:result.decision||'hold',text:result.text,blocked:(result.blocked||[]).map(x=>({heroName:x.heroName,enemies:x.risks.flatMap(r=>r.enemies)})),directions:(result.directions||[]).map(d=>({
   title:d.title,heroName:d.heroName,kind:d.kind,gains:d.gains,costs:d.costs,remaining:d.remaining,
   matchups:d.matchups.map(m=>({name:m.name,marker:m.marker})),conditions:d.conditions
 }))};
}
if(typeof module!=='undefined')module.exports={evaluateCurrent,evaluateCached,oldEvidence,mapContext,summary};
if(typeof window!=='undefined')window.OWPickCapabilityBridge={evaluateCurrent,evaluateCached,oldEvidence,mapContext,summary};
