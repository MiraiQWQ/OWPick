/* OWPick 共用核心 · 推荐打分
   推荐分 = 克制（对面坦克加权）+ 地图 + 队友搭配 + 版本强度 + 阵容风格 + 熟练度；
   这局形势（粗估胜率）、换人建议、逐个应对、威能推荐、桌面版悬浮窗摘要 deskSummary()。
   这里只算数，不拼 HTML：界面拿结果自己画 */
'use strict';
(function(){
const OW = window.OW;
const {cfg, ROLE_CN, ROLE_ORDER} = OW.util;
const D = OW.data, H = D.H, HEROES = D.HEROES, Hs = OW.history;
const {counterEvidence, S, heroStat, heroStyle, teamStyle, styleEdge, mapBonus, mapActive, curMap, MAP_W, MODE_CN, ARCH_CN} = D;
const st8 = () => OW.session.state;

/** 我方阵容各职业还缺几个（5 人 1-2-2，6 人 2-2-2），没有空位时返回 null。
   标了自己那格时不算自己：剩下的空位就是“你这个位置该补什么” */
function allyNeeds(){
  const state = st8();
  const filled = state.ally.filter((s,i)=>i!==state.me && H[s.hero]);
  if(filled.length >= state.ally.length || !filled.length) return null;
  const target = state.ally.length >= 6 ? {tank:2, damage:2, support:2} : {tank:1, damage:2, support:2};
  const need = {...target};
  filled.forEach(s=>{ need[H[s.hero].role]--; });
  return need;
}
/** 这一局该在哪些职业里给你挑：按阵容判断，不是硬算全部职业。
   - 标了自己、5v5：固定职责（排位锁职业），只在本职业里挑，不管队友认成了什么
   - 标了自己、6v6：自己的职业还没被队友占满就在本职业里挑；队友已经把这个职业占满了（比如已有两个坦克），就改到缺人的职业里挑
   - 没标自己：只在还缺人的职业里挑；不缺人时看“职业”筛选
   返回 {roles: 职业数组（null = 全部）, over: 你的职业已经被队友占满（只有 6v6 会是 true）} */
function pickRoles(mine, needs){
  const needRoles = needs ? ROLE_ORDER.filter(r=>needs[r] > 0) : [];
  if(mine){
    const r = H[mine].role;
    if(!D.is6() || !needs || needs[r] > 0 || !needRoles.length) return {roles:[r], over:false};
    return {roles:needRoles, over:true};
  }
  if(needRoles.length) return {roles:needRoles, over:false};
  return {roles: cfg.role !== 'all' ? [cfg.role] : null, over:false};
}
const rolesCn = roles => roles ? roles.map(r=>ROLE_CN[r]).join(' / ') : '全部';
const SYN_W = 1.5;     // 搭配加成（百分点）× 1.5 = 加进推荐分的分数
const TIER_W = 1;      // 英雄胜率比 50% 高 / 低的百分点 × 1 = 加进推荐分的分数
const STYLE_W = 2;     // 风格优势（-1 ~ 1）× 2 = 加进推荐分的分数
const DUO_W = 1.5;     // 6v6 双坦搭配（duos.js，约 -3 ~ 3，和搭档一样按“多赢几个百分点”估）× 1.5 = 加进推荐分的分数
const SWAP_MIN = 2;
const LOW_COVERAGE_SWAP_MIN=4; // 证据覆盖不足一半，较小分差不宜推动换人。
const FIT_MARGIN = 1; // 不确定的阵容适配至少领先明确克制 1 分，才作为首选的条件性替换。    // 同职业里最好的比现在的英雄高出这么多分，才建议换
/** 对面坦克的克制分要乘的倍数：5v5 只有一个坦克，大家都要和它打交道，影响最大；6v6 有两个，稍微加一点 */
const tankW = () => D.is6() ? 1.2 : 1.5;
const roleW = id => H[id] && H[id].role === 'tank' ? tankW() : 1;
// 按自身职责区分关注对象；归一到原 5v5 1-2-2 权重总量 5.5，保留换人分差尺度。
const ROLE_WEIGHTS={tank:[2.2,1,1],damage:[1.2,1.5,.9],support:[1.6,1.3,.6]};
function roleWeightFor(candidate,enemy){
  if(D.is6()||cfg.roleWeighting===false)return roleW(enemy);
  const row=ROLE_WEIGHTS[H[candidate]?.role],i=ROLE_ORDER.indexOf(H[enemy]?.role);
  return row&&i>=0?row[i]*5.5/(row[0]+2*row[1]+2*row[2]):roleW(enemy);
}
const myHero = () => { const state = st8(); return state.me >= 0 && H[state.ally[state.me]?.hero] ? state.ally[state.me].hero : ''; };
// 未选英雄：只接受本张记分板、完整职责图标和自己高亮行。6v6 不锁职责。
function prePickRole(){
  const s=st8();
  if(D.is6() || myHero()) return '';
  // 手动纠正当前截图；全部表示退出个人职责筛选。
  if(s.roleOverride!==null && s.roleOverride!==undefined) return ROLE_ORDER.includes(s.roleOverride) ? s.roleOverride : '';
  if(s.me<0 || !s.boardRoles?.length) return '';
  return ROLE_ORDER.includes(s.boardRoles[s.me]) ? s.boardRoles[s.me] : '';
}
function prePickSelection(){
  const role=prePickRole();
  return role ? {roles:[role],over:false,prePick:true,manual:!!st8().roleOverride} : null;
}
/* ---------- 开局推荐：刚开局对面还没定，按地图和队友推荐 ----------
   刚开局（准备阶段）记分板上对面的头像都是问号，队友已经选了的能看到。认出“刚开局”的两种情况：
   - 截图右上角的比赛时间在 OPEN_SEC 秒以内（mapocr.readClock 读的，存在 session.state.clock）；
   - 比赛时间未知、敌方明确都是问号，或手动输入尚无敌人且有队友/地图。识别失败不等于开局。
   这时推荐分不算克制、不算对面的风格（对面还会换），改成：地图胜率 + 和队友的搭配 + 6v6 双坦 + 和队友打法风格合不合
   + 版本强度 + 熟练度，缺的职业照样优先。对面定了再截一张图，就按克制推荐 */
const OPEN_MAP_MIN = 1; // 与该英雄跨图平均胜率的差，单位为百分点，已按样本量收缩
const OPEN_SEC = 15;
const OPEN_VERSION_MIN = 51.5; // A/S 级：已按样本量或出场率收缩的整体胜率，非对位胜率
const FIT_W = 1.5;   // 和队友风格合不合（-1 ~ 1）× 1.5 = 加进推荐分的分数
/** 现在是不是刚开局：{why: 'clock'（比赛时间）/ 'noenemy'（对面还没认出人）, sec}；不是返回 null */
function openingInfo(){
  if(!cfg.openOn) return null;
  const state = st8();
  const nEnemy = state.enemy.filter(s=>H[s.hero]).length, nAlly = state.ally.filter((s,i)=>i!==state.me && H[s.hero]).length; // 队友（不算自己）
  const sec = Number.isFinite(state.clock) ? state.clock : null;
  // 任意敌方英雄已识别即结束开局；超过 15 秒时不能因识别失败再回退到开局。
  if(nEnemy || !(nAlly || curMap() || state.enemy.every(s=>s.unknown))) return null;
  if(sec != null) return sec <= OPEN_SEC ? {why:'clock', sec} : null;
  // 时间 OCR 未识别时，仅把明确问号或无截图的手动开局视为准备阶段。
  if(state.enemy.some(s=>s.thumbUrl) && !state.enemy.every(s=>s.unknown)) return null;
  return {why:'noenemy', sec};
}
/** 风格 a 和队友平均风格 b 合不合：一样的打法 +，差得远 −（约 -1 ~ 1） */
function styleFit(a, b){ let s = 0; for(let i=0;i<3;i++) s += a[i]*b[i]; return (s - 1/3) * 1.5; }
/** 打分用的局面：敌方英雄、队友（标了自己时不算自己那格）、地图、搭配 / 强度 / 风格开关；刚开局时 opening 有值、不看对面 */
// 当前整队矩阵：仅覆盖已识别英雄；未知不制造负分，也不作为安全证据。
function teamMatrix(ally,enemies){
  const byEnemy={}, byAlly={};let known=0,total=0;
  for(const e of enemies){let hits=[], threat=0;
    for(const a of ally){
      const p=OW.review.pair(a,e), reverse=OW.review.pair(e,a);
      (byAlly[a]??={})[e]={score:p.score, direction:!!(p.review?.tier||(p.ev?.kind==='duel'&&p.ev.paired&&p.ev.sample>=200)||(p.me&&!p.me.stale&&!p.me.derived)||a===e)};
      if(p.score!=null){total+=p.score;known++;}
      if(reverse.clear&&reverse.score>=1.5){hits.push(a);threat+=reverse.score;}
    }
    byEnemy[e]={hits,threat,priority:hits.length>=2?1+.25*Math.min(1,threat/6):1};
  }
  return {byEnemy,byAlly,total,known,possible:ally.length*enemies.length};
}
function teamWeight(id,e,ctx){
  const base=roleWeightFor(id,e);
  if(cfg.teamAudit===false||!ctx.matrix||!ctx.enemies.length)return base;
  let old=0,newWeight=0;
  for(const en of ctx.enemies){const w=roleWeightFor(id,en);old+=w;newWeight+=w*(ctx.matrix.byEnemy[en]?.priority??1);}
  return newWeight?base*(ctx.matrix.byEnemy[e]?.priority??1)*old/newWeight:base;
}
// 只标记当下官方技能能确认的战术特性，不将英雄身份等同于单挑胜率。
const CURRENT_CLOSE_GUARDS={
  mei:['冰霜冲击枪',/减速|近距离/],symmetra:['光子发射器',/近距离光束/],
  reaper:['地狱火霰弹枪',/霰弹枪|近距离/],dmon:['等离子剑',/近战/],
  shion:['机动闪避',/疾冲/],vendetta:['旋风疾步',/猛冲/],brigitte:['火箭连枷',/近战/]
};
const CURRENT_BURST_GUARDS={sojourn:['电磁炮',/高|能量|射击/],bastion:['强攻模式',/机枪|火力/],cassidy:['闪光弹',/无法使用位移/]};
function currentTrait(id,table){
  return !!table[id]&&(D.heroInfo(id)?.ab||[]).some(x=>x[0]===table[id][0]&&table[id][1].test(x[1]));
}
const ENTRY_HEROES=new Set(['winston','doomfist','venture','reaper','symmetra','genji','tracer','wrecking-ball','reinhardt']);
const FULL_SUSTAIN=new Set(['ana','baptiste','kiriko','lifeweaver','juno','wuyang','doctrine','moira']);
const UTILITY_SUSTAIN=new Set(['zenyatta','lucio','brigitte']);
const CLOSE_SUPPORT=new Set(['lucio','brigitte','moira','sombra']);
const RANGED_SUPPORT=new Set(['ana','baptiste','zenyatta','mercy','lifeweaver','illari','doctrine']);
const LONG_MAPS=new Set(['circuit-royal','havana','junkertown','dorado','watchpoint-gibraltar']);
const verifiedHero=id=>!!D.heroInfo(id)?.ab?.length;
function teamRiskAudit(id,ctx,negative,staleReasons={},targets=[]){
  if(cfg.teamAudit===false||ctx.opening||ctx.enemies.length<3)return [];
  const risks=[];
  if(id==='sombra'&&!targets.length&&Object.keys(staleReasons).length)risks.push({type:'rework',heroes:Object.keys(staleReasons),text:'涉及支援版黑影旧机制待复核，且没有经确认的明确克制目标；不作为首选'});
  if(negative.length>=2)risks.push({type:'opponents',heroes:negative.slice(),text:'面对至少两名已确认不利对手，不把局部克制当作全队优势'});
  if(ENTRY_HEROES.has(id)&&verifiedHero(id)){
    const guards=ctx.enemies.filter(e=>currentTrait(e,CURRENT_CLOSE_GUARDS));
    const burst=ctx.enemies.filter(e=>currentTrait(e,CURRENT_BURST_GUARDS));
    if(guards.length>=2||(guards.includes('mei')&&burst.length>=1))
      risks.push({type:'entry',heroes:[...new Set([...guards,...burst])],text:'需要近身或切入，而多个对手有近身限制或爆发火力；切入路线未确认'});
  }
  const mine=ctx.mine, mates=ctx.mates||[];
  if(mine&&mine!==id&&H[id]?.role==='support'&&H[mine]?.role==='support'&&verifiedHero(id)&&verifiedHero(mine)){
    const other=mates.filter(a=>H[a]?.role==='support');
    const core=mates.filter(a=>H[a]?.role!=='support');
    const poke=core.filter(a=>heroStyle(a)?.[0]>=.5).length;
    const dive=ctx.enemies.filter(e=>heroStyle(e)?.[2]>=.5).length;
    const long=LONG_MAPS.has(curMap()?.id);
    if(other.length&&other.every(a=>UTILITY_SUSTAIN.has(a)&&verifiedHero(a))&&FULL_SUSTAIN.has(mine)&&UTILITY_SUSTAIN.has(id)&&
      (poke>=2||long))
      risks.push({type:'sustain',heroes:other,text:'换人后双支援偏功能或近身治疗，可能失去当前持续治疗；远程阵容需要确认治疗覆盖'});
    if(long&&poke>=2&&dive<2&&RANGED_SUPPORT.has(mine)&&CLOSE_SUPPORT.has(id))
      risks.push({type:'range',heroes:core.filter(a=>heroStyle(a)?.[0]>=.5),text:'长枪线地图的远程核心可能失去枪位增益或稳定治疗，近身功能支援需有跟进'});
  }
  return risks;
}
function recCtx(){
  const state = st8();
  const opening = openingInfo();
  const seen = state.enemy.map(s=>s.hero).filter(x=>H[x]); // 认出的敌人（开局时还会换，只拿来列“每个敌人最怕谁”）
  const enemies = opening ? [] : seen;
  const mates = state.ally.filter((s,i)=>i!==state.me).map(s=>s.hero).filter(x=>H[x]);
  const ally=state.ally.map(s=>s.hero).filter(a=>H[a]), mine=myHero();
  const matrix=!opening&&cfg.teamAudit!==false&&ally.length&&enemies.length?teamMatrix(ally,enemies):null;
  return {
    enemies, seen, mates, mine, matrix, opening, mapOpening:!!opening && mapActive(),
    waitingForEnemy:!seen.length && !opening && (Number.isFinite(state.clock) && state.clock>OPEN_SEC || state.enemy.some(s=>s.thumbUrl)),
    useMap: mapActive(), useSyn: cfg.synOn && D.hasSyn(), useTier: cfg.tierOn && D.hasStats(), useFam: cfg.famOn,
    eStyle: cfg.styleOn && !opening ? teamStyle(enemies) : null,
    aStyle: cfg.styleOn && opening ? teamStyle(mates) : null,
    useDuo: D.is6() && cfg.synOn,
  };
}
// 经验优先，机制仅补足差额。分歧时沿用实战和机制，不替任一站投票。
function rankAdvice(rows){
  const range = D.rankRange();
  if(!range || range[1] < 7) return null;
  const tips = [], singles = [], disagreements = [];
  for(const row of rows){
    if(cfg.poolOnly && !Hs.inPool(row.h.id)) continue;
    for(const [enemy,r] of Object.entries(row.reviews)){
      const pair = {hero:row.h.cn,enemy:H[enemy].cn,reason:[row.strengths[enemy],r.reason].filter(Boolean).join(" · "),conflict:r.conflict};
      if(r.state==='split') disagreements.push(pair);
      if(r.state==='good' && row.targets.includes(enemy)) tips.push(pair);
      if(r.state==='singleGood' && row.targets.includes(enemy)) singles.push(pair);
    }
  }
  return {notice:D.is6()?'6v6 无分段位数据，优先参考两站经验与技能机制。':D.rankAdjustmentText()+'；优先参考两站经验与技能机制。',tips,singles,disagreements};
}
const M=(a,b)=>OW.review.pair(a,b).score;
function evalHero(id, ctx){
  const reviews = {}, targets=[], strengths={}, evidenceBy={}, unknown=[], conditions={}, negative=[], staleReasons={}; let experience = 0, evidenceWeight=0, evidenceTotal=0, positiveReviewed=0, positiveEvidence=0;
  let counter = 0, known = 0, statKnown = 0, mechanic = 0, sy = 0; const parts = [], syn = [], partEvidence = {}, mechanics = [];
  for(const e of ctx.enemies){
    const pair=OW.review.pair(id,e);
    const {ev,me,review,stat}=pair, w=teamWeight(id,e,ctx);
    // 未核实方向不是中立。双站/机制/可靠对拼权重 1，单站经验 0.5；镜像中立不增加正向证据。
    const reviewed=!!review?.tier && ['good','bad','singleGood','singleBad'].includes(review.state);
    const mechanicKnown=!!me && !me.stale && !!me.score && !me.derived;
    const derivedKnown=!!me && !me.stale && !!me.score && !!me.derived;
    const duelKnown=ev?.kind==='duel' && ev?.paired && ev.sample>=200 && !ev.mismatch && !ev.rawConflict;
    const strength=id===e?1:mechanicKnown||duelKnown||(reviewed&&!review.state.startsWith('single'))?1:reviewed||derivedKnown ? .5 : 0;
    evidenceBy[e]={weight:strength,score:pair.score}; evidenceTotal+=w; evidenceWeight+=w*strength;
    if(!strength) unknown.push(e);
    if((reviewed && review.score>0)||mechanicKnown&&me.score>0) positiveReviewed++;
    if(strength && id!==e && pair.score>0) positiveEvidence++;
    if(pair.condition)conditions[e]=pair.condition;
    if(pair.staleReason)staleReasons[e]=pair.staleReason;
    if(pair.score<=-1.5 && OW.review.pair(e,id).clear)negative.push(e);
    if(pair.clear && !targets.includes(e)){
      targets.push(e);
      strengths[e]=pair.strength+(review?.effect?' · '+review.effect:'');
    }
    if(ev){ counter+=stat*w; statKnown++; parts.push([e,stat]); partEvidence[e]={...ev,score:stat,statBase:pair.statBase,statWeight:pair.statWeight}; }
    if(me){ mechanics.push([e,me]); mechanic+=pair.mechanic*w; }
    if(review){ reviews[e]=review; experience+=pair.experience*w; }
    if(pair.score!=null) known++;
  }
  mechanic = Math.max(-D.MECHANIC_CAP,Math.min(D.MECHANIC_CAP,mechanic));
  if(ctx.useSyn) for(const a of ctx.mates){ const v = S(id, a); if(v!=null){ sy += v; syn.push([a, v]); } }
  const mapSource=ctx.useMap?D.mapBonusDetail(id):null, mb=mapSource?.value??0;
  const st = ctx.useTier && (!ctx.opening || !D.is6() || D.statMode(id)==='6v6') ? heroStat(id) : null, tb = st ? st.wr - 50 : 0;
  const hs = ctx.eStyle && ctx.eStyle.main >= 0 ? heroStyle(id) : null, se = hs ? styleEdge(hs, ctx.eStyle.v) : 0;
  const fb = ctx.useFam ? Hs.famBonus(id) : 0;
  // 6v6 双坦：和队里已有的坦克配不配（duos.js）；队里已经两个坦克时取平均
  const duo = [];
  if(ctx.useDuo) for(const a of ctx.mates){ const v = D.duo(id, a); if(v!=null) duo.push([a, v]); }
  const db = duo.length ? duo.reduce((s,p)=>s+p[1], 0)/duo.length : 0;
  // 开局：和队友打法风格合不合（队友风格明显时才算）；开局不看克制，known 记 1，免得被“没有克制数据”筛掉
  const ah = ctx.aStyle && ctx.aStyle.main >= 0 ? heroStyle(id) : null, af = ah ? styleFit(ah, ctx.aStyle.v) : 0;
  if(ctx.opening) known = 1;
  const matchupScore=counter+mechanic+experience;
  const rankAdjusted=D.rankActive() && !ctx.opening && !!ctx.enemies.length;
  const rankBoost=rankAdjusted && st ? Math.max(-.25,Math.min(.25,tb*.1)) : 0;
  const contextRaw=mb*MAP_W + sy*SYN_W + (rankAdjusted?0:tb*TIER_W) + se*STYLE_W + fb + db*DUO_W + af*FIT_W;
  // 有对手时，辅助项只能微调排序。即使两边取极值，也不能抹平一分对位差。
  const confirmed=ctx.mapOpening && mb>=OPEN_MAP_MIN && OW.review.mapConfirmed(curMap().id,id);
  const extra=contextRaw-mb*MAP_W;
  // 地图提升每档相差 0.1 个百分点。非地图因素只用于同档排序。
  const contextScore=ctx.mapOpening ? mb*MAP_W + .1*extra/(3+Math.abs(extra))
    : ctx.opening ? contextRaw : rankAdjusted ? rankBoost+.2*contextRaw/(3+Math.abs(contextRaw)) : .45*contextRaw/(3+Math.abs(contextRaw));
  const coverage=evidenceTotal?evidenceWeight/evidenceTotal:0;
  const confidence=coverage>=.75?'高':coverage>=.5?'中':'低';
  const risks=teamRiskAudit(id,ctx,negative,staleReasons,targets);
  const prioritized=ctx.matrix?ctx.enemies.filter(e=>ctx.matrix.byEnemy[e]?.priority>1):[];
  const currentScores=ctx.matrix?.byAlly?.[ctx.mine];
  const compared=ctx.enemies.filter(e=>currentScores?.[e]?.direction&&Number.isFinite(currentScores[e].score)&&evidenceBy[e]?.weight>=.5&&Number.isFinite(evidenceBy[e]?.score));
  const teamDelta=compared.length?compared.reduce((sum,e)=>sum+evidenceBy[e].score-currentScores[e].score,0):null;
  return {h:H[id], mapOpening:ctx.mapOpening, confirmed, openingVersionStrong:!!ctx.opening && Number.isFinite(st?.wr) && st.wr>=OPEN_VERSION_MIN, targets, strengths, conditions, evidenceBy, unknown, negative, staleReasons, risks, riskLimited:risks.length>0, prioritized, teamDelta, teamCompared:compared.length, coverage, confidence, positiveReviewed, positiveEvidence, matchupScore, contextScore, contextRaw, rankAdjusted, rankBoost, reviews, experience, score: matchupScore+contextScore, counter, known, statKnown, mechanic, mechanics, parts, partEvidence, mb, sy, syn, tb, se, st, fb, duo, db, af, mapSource,
    sm: hs ? ctx.eStyle.main : -1, am: ah ? ctx.aStyle.main : -1};
}
/** 主界面与悬浮窗共用候选选择。标出自己时优先遵守实际可选职责、永不推荐队友正在用的英雄；
   没标自己时可按职业筛选查看理论应对。严格英雄池仅由明确开关决定，空池也不能自动放宽。 */
function candidateHeroes(ctx, roles, personal){
  const taken = new Set(ctx.mates);
  return HEROES.filter(h=>(!roles || roles.includes(h.role))
    && !((personal || cfg.excl) && taken.has(h.id))
    && (!cfg.poolOnly || Hs.inPool(h.id)));
}
/** 推荐列表：个人推荐遵守实际可选职责；未标自己时按职业筛选、可选排除队友和补位优先。
   返回 {ctx, enemies, mine, cands: 候选英雄, rows: 排好序的 evalHero 结果, needs, lack: ['坦克 1', …]} */
// 地图、熟练度和版本强度只在符合克制条件的候选之间排序。
// 先在实际可选职责、英雄池内寻找地图强势；只有整个候选集都不满足门槛才回退版本。
function openingRows(evaluated,ctx,extraRows=[]){
  if(!ctx.opening)return {mode:'',rows:evaluated.filter(r=>eligible(r,ctx))};
  const mapRows=ctx.mapOpening?evaluated.filter(r=>r.confirmed||r.mb>=2):[];
  const versionRows=evaluated.filter(r=>r.openingVersionStrong);
  // 没有地图且关闭版本参考/没有启用版本数据：保留原有队友搭配参考，但明确不称其为版本强势。
  const mode=mapRows.length?'map':versionRows.length?'version':!ctx.mapOpening&&!ctx.useTier?'team':'none';
  for(const r of [...evaluated,...extraRows]){
    r.mapOpening=mode==='map'&&(r.confirmed||r.mb>=2);
    r.versionOpening=mode==='version'&&r.openingVersionStrong;
    if(mode==='version'){
      // 版本整体强度优先，其他因素只做微调；避免不突出的地图或熟练度把弱势候选推上去。
      const other=r.contextRaw-r.tb*TIER_W;
      r.contextScore=r.tb*TIER_W+.1*other/(3+Math.abs(other));
      r.score=r.contextScore;
    }
  }
  return {mode,rows:mode==='map'?mapRows:mode==='version'?versionRows:mode==='team'?evaluated:[]};
}
function eligible(row,ctx){
  return !!ctx.opening || (!row.riskLimited && row.targets.length>0 && row.matchupScore>=1);
}
// 单个明确克制仍使用原来的门槛。多名对手有经验或机制支持的净优势放到独立的「阵容适配」列表。
function fitEligible(row,ctx){
  return !ctx.opening && !row.riskLimited && ctx.enemies.length>=2 && !eligible(row,ctx) && row.matchupScore>=1 &&
    row.positiveReviewed>=1 && row.positiveEvidence>=2 && row.coverage>=.3;
}
function riskEligible(row,ctx){return !ctx.opening && row.riskLimited && row.matchupScore>=1 && (row.targets.length>0 || (row.positiveReviewed>=1&&row.positiveEvidence>=2&&row.coverage>=.3));}
function sharedImprovement(row,cur,ctx){
  let n=0,delta=0;
  for(const e of ctx.enemies){ const a=row.evidenceBy[e],b=cur.evidenceBy[e];
    if(a?.weight && b?.weight && a.score!=null && b.score!=null){ n++; delta+=(a.score-b.score)*teamWeight(row.h.id,e,ctx); }
  }
  return {n,delta};
}
function comparePicks(a,b){
  return Number(b.confirmed)-Number(a.confirmed) || b.score-a.score;
}
// 分差不超过 1 分时，用覆盖≥75%的候选替代覆盖<50%的组首；不改原分数、不伪造额外证据。
function orderCandidates(rows,ctx,tier=()=>0){
  rows.sort((a,b)=>tier(a.h)-tier(b.h)||comparePicks(a,b));
  if(ctx.opening)return rows;
  for(let start=0;start<rows.length;){
    let end=start+1;while(end<rows.length&&tier(rows[end].h)===tier(rows[start].h))end++;
    const top=rows[start];
    if(top.coverage<.5){const j=rows.findIndex((r,i)=>i>start&&i<end&&r.coverage>=.75&&top.score-r.score<=1);
      if(j>=0){const r=rows.splice(j,1)[0];r.reliabilityPreferred=true;rows.splice(start,0,r);}
    }
    start=end;
  }
  return rows;
}
const swapThreshold=(row,ctx)=>!ctx.opening&&row?.coverage<.5?LOW_COVERAGE_SWAP_MIN:SWAP_MIN;
function recList(){
  const ctx = recCtx(), enemies = ctx.enemies, mine = myHero();
  const needs = cfg.fill ? allyNeeds() : null;
  const personal = mine ? pickRoles(mine, needs) : prePickSelection();
  const roles = personal ? personal.roles : cfg.role === 'all' ? null : [cfg.role];
  const cands = candidateHeroes(ctx, roles, !!personal);
  if(!enemies.length && !ctx.opening) return {ctx, enemies, mine, cands, rows:[], fitRows:[], riskRows:[], needs:null, lack:[], personal};
  const evaluated=cands.map(h=>evalHero(h.id,ctx));
  const selection=openingRows(evaluated,ctx), rows=selection.rows;
  ctx.openingMode=selection.mode;
  const fitRows=evaluated.filter(r=>fitEligible(r,ctx));
  const riskRows=evaluated.filter(r=>riskEligible(r,ctx));
  // 未标自己：缺的职业优先，已满员的职业靠后。个人推荐已筛选实际职责，按分数与悬浮窗一致。
  const tier = h => !needs || personal ? 0 : needs[h.role] > 0 ? 0 : needs[h.role] === 0 ? 1 : 2;
  orderCandidates(rows,ctx,tier);
  orderCandidates(fitRows,ctx,tier);
  orderCandidates(riskRows,ctx,tier);
  const lack = needs ? ROLE_ORDER.filter(r=>needs[r]>0).map(r=>`${ROLE_CN[r]} ${needs[r]}`) : [];
  return {ctx, enemies, mine, cands, rows, fitRows, riskRows, needs, lack, personal};
}
/** 推荐列表上面那行小字：针对几名敌人、坦克加权、地图、英雄池、还缺什么 */
/** 开局推荐那一句：「刚开局（0:32）」/「对面还没选人」 */
function openingText(op){
  if(!op) return '';
  const t = op.sec != null ? `${Math.floor(op.sec/60)}:${String(op.sec%60).padStart(2,'0')}` : '';
  return op.why === 'clock' ? `刚开局（${t}），对面还会换人` : '对面还没选人';
}
function recSubText(res){
  const state = st8();
  const personalText = res.personal
    ? res.personal.prePick ? ` · ${res.personal.manual?'手动指定':'已识别职责'}：${rolesCn(res.personal.roles)}（尚未选英雄）` : ` · 个人推荐：${rolesCn(res.personal.roles)}（取消「我」标记可查看其他职业）` : '';
  if(res.ctx?.openingMode==='map') return '开局推荐 · '+curMap().cn+' · 双重支持优先（提升 ≥1 个百分点），仅统计需 ≥2 个百分点' + personalText + (cfg.poolOnly ? ' · 只看英雄池' : '');
  if(res.ctx?.openingMode==='version') return '开局推荐 · 暂无突出地图候选，改看版本强势（≥51.5% · '+(D.is6()?'6v6':D.rankActive()?D.rankText():'5v5 全段位')+'） · 不看敌人克制'+personalText+(cfg.poolOnly?' · 只看英雄池':'');
  if(res.ctx?.openingMode==='none') return '开局推荐 · 暂无满足地图或版本强势门槛的候选 · 不看敌人克制'+personalText+(cfg.poolOnly?' · 只看英雄池':'');
  if(res.ctx && res.ctx.opening) return `开局参考：${openingText(res.ctx.opening)}，仅参考队友搭配（未使用版本强度），不看克制` + useMapText() + (cfg.poolOnly ? ' · 只看英雄池' : '') + personalText
    + (res.lack.length ? ` · ${state.me>=0 ? '除你以外还缺' : '我方还缺'} ${res.lack.join('、')}` : '');
  return `明确克制 / 阵容适配 / 风险备选 · 对面 ${res.enemies.length} 人` + (D.rankActive()?' · '+D.rankAdjustmentText():'') + (!D.is6() && cfg.roleWeighting!==false?' · 职责差异加权':res.enemies.some(e=>H[e].role==='tank') ? ` · 对面坦克 ×${tankW()}` : '') + useMapText() + (cfg.poolOnly ? ' · 只看英雄池' : '') + personalText
    + (res.lack.length ? ` · ${state.me>=0 ? '除你以外还缺' : '我方还缺'} ${res.lack.join('、')}` : '');
}
const useMapText = () => mapActive() ? ` · ${curMap().cn}` : '';
/** 逐个应对：按对我方的威胁排序（这个敌人对我方每个人的克制分之和），每个敌人后面是最克它的英雄（从 cands 里挑）。
   返回 [{e, t: 威胁, n: 有数据的我方人数, hits: [[我方英雄, 分]...], best: [[英雄, 分]...], focus: 是否重点针对, nodata}] */
function threats(enemies, cands){
  const state = st8();
  const allies = state.ally.map(s=>s.hero).filter(x=>H[x]);
  const list = [...new Set(enemies)].map(e=>{
    let t = 0, n = 0; const hits = [];
    for(const a of allies){ const v = M(e, a); if(v!=null){ t += v; n++; if(v >= 2) hits.push([a, v]); } }
    return {e, t, n, hits: hits.sort((a,b)=>b[1]-a[1])};
  });
  if(allies.length) list.sort((a,b)=>(b.n?b.t:-99)-(a.n?a.t:-99));
  list.forEach((x,i)=>{
    x.best = cands.map(h=>[h.id, OW.review.pair(h.id,x.e)]).filter(([,p])=>p.clear).map(([id,p])=>[id,p.score]).sort((a,b)=>b[1]-a[1]).slice(0,5);
    x.mechanics = cands.map(h=>[h.id,D.mechanicalEvidence(h.id,x.e)]).filter(p=>p[1] && !p[1].stale && p[1].direction>0 && OW.review.pair(p[0],x.e).clear)
      .sort((a,b)=>b[1].score-a[1].score).slice(0,4);
    x.nodata = !!(H[x.e] && H[x.e].nodata);
    x.focus = i===0 && !!x.n && x.t >= 3;
  });
  return {list, hasAllies: allies.length > 0};
}
/** 换人建议：标了自己那格、认出了自己的英雄时，和同职业（排位锁职业）的其他英雄比一比。
   不该显示时返回 null；否则 {mine, role, cur, alts, best, diff, kind: nodata / none / go / close / stay} */
function swapPlan(ctx){
  const mine = myHero();
  if(!mine || (!ctx.enemies.length && !ctx.opening)) return null;
  const role = H[mine].role;
  // 6v6 队友已经把你这个职业占满了（比如已有两个坦克）：改到缺人的职业里挑；5v5 固定职责，只比同职业
  const {roles, over} = pickRoles(mine, cfg.fill ? allyNeeds() : null);
  const cur = evalHero(mine, ctx);
  const allEvaluated=candidateHeroes(ctx,roles,true).map(h=>h.id===mine?cur:evalHero(h.id,ctx));
  const selected=openingRows(allEvaluated,ctx,allEvaluated.includes(cur)?[]:[cur]);
  const evaluated=allEvaluated.filter(r=>r.h.id!==mine);
  const alts=orderCandidates(selected.rows.filter(r=>r.h.id!==mine),ctx).slice(0,3);
  const fitAlts=orderCandidates(evaluated.filter(r=>fitEligible(r,ctx)),ctx).slice(0,3);
  const riskAlts=orderCandidates(evaluated.filter(r=>riskEligible(r,ctx)),ctx).slice(0,3);
  let best=alts[0], bestType=best?(ctx.opening?selected.mode:'clear'):'';
  const fit=fitAlts[0];
  if(fit && (!best || (fit.coverage>=.5 && fit.score>=best.score+FIT_MARGIN))){best=fit;bestType='fit';}
  // 严格池内的保底只能依据双方均有方向证据的对位改善，绝不能因为候选缺数据而获益。
  if(cfg.poolOnly&&!ctx.opening&&!over&&cur.matchupScore<0&&(!best||best.score-cur.score<swapThreshold(best,ctx))){
    const safer=evaluated.filter(r=>{const shared=sharedImprovement(r,cur,ctx);return !r.riskLimited && r.score-cur.score>=swapThreshold(r,ctx) &&
      r.matchupScore-cur.matchupScore>=SWAP_MIN && shared.n>=2 && shared.delta>=SWAP_MIN;}).sort(comparePicks)[0];
    if(safer){best=safer;bestType='fallback';}
  }
  const comparisonUnknown=selected.mode==='version'&&!cur.st&&!!best;
  const diff=best&&!comparisonUnknown?best.score-cur.score:0;
  const kind = comparisonUnknown&&!over?'close':over ? (best ? 'go' : 'none') : !cur.known ? 'nodata' : !best ? 'none' : diff >= swapThreshold(best,ctx) ? 'go' : diff > 0 ? 'close' : 'stay';
  return {mine, role, cur, alts, fitAlts, riskAlts, best, bestType, diff, kind, over, roles, seen:ctx.enemies.length, total:cfg.slots, opening:!!ctx.opening, mapOpening:selected.mode==='map', openingMode:selected.mode, comparisonUnknown,
    sub: (over ? `队友${ROLE_CN[role]}已满，在缺人的职业（${rolesCn(roles)}）里比一比` : `同职业（${ROLE_CN[role]}）里比一比`) + useMapText() + (cfg.poolOnly ? ' · 只看英雄池' : '') + (ctx.useSyn && ctx.mates.length ? ' · 含队友搭配' : '')};
}

/* ---------- 这局形势：双方阵容对比，粗略估计胜率 ----------
   参考 Counterwatch 的做法：克制、搭配、地图、版本强度、风格各算一个“我方多赢几个百分点”，加起来，
   阵容没认全时往 50% 拉，最后限制在 10%~90%，免得看起来太绝对 */
const MATCH_K = {counter:2, syn:0.5, style:3, duo:1};
const avg = a => a.length ? a.reduce((s,x)=>s+x, 0)/a.length : 0;
function teamSynSum(ids){
  let s = 0;
  for(let i=0;i<ids.length;i++) for(let j=i+1;j<ids.length;j++){ const v = S(ids[i], ids[j]); if(v!=null) s += v; }
  return s;
}
/** 一队里坦克两两的双坦搭配平均（只在 6v6 有意义），没有两个坦克返回 0 */
function teamDuo(ids){
  const t = ids.filter(id=>H[id].role === 'tank'); let s = 0, n = 0;
  for(let i=0;i<t.length;i++) for(let j=i+1;j<t.length;j++){ const v = D.duo(t[i], t[j]); if(v!=null){ s += v; n++; } }
  return n ? s/n : 0;
}
function matchup(){
  const state = st8();
  const A = state.ally.map(s=>s.hero).filter(x=>H[x]), E = state.enemy.map(s=>s.hero).filter(x=>H[x]);
  if(!A.length || !E.length) return null;
  let cs = 0, cw = 0;
  for(const a of A) for(const e of E){ const v = counterEvidence(a,e)?.teamScore; if(v!=null){ const w = roleW(a)*roleW(e); cs += v*w; cw += w; } }
  const parts = [['对位统计', cw ? cs/cw*MATCH_K.counter : 0, '我方每个人对敌方每个人的降权后对位指数平均（坦克加权，非实测胜率）']];
  // 搭配是队内两两相加：6 人有 15 对、5 人 10 对，按对数折算成 5 人的量级，6v6 不会被放大
  const pairK = 10 / (state.ally.length*(state.ally.length-1)/2);
  if(cfg.synOn && D.hasSyn()) parts.push(['搭配', (teamSynSum(A) - teamSynSum(E))*pairK*MATCH_K.syn, '队内两两搭档加成的合计（按 5 人队的对数折算），我方减敌方']);
  if(cfg.synOn && D.is6()){
    const da = teamDuo(A), de = teamDuo(E);
    if(da || de) parts.push(['双坦', (da - de)*MATCH_K.duo, '双方两个坦克配不配（duos.js 经验分），我方减敌方']);
  }
  if(mapActive()) parts.push(['地图', avg(A.map(mapBonus)) - avg(E.map(mapBonus)), `双方英雄在${curMap().cn}的胜率加成平均，我方减敌方`]);
  if(cfg.tierOn && D.hasStats()){
    const wr = ids => avg(ids.map(heroStat).filter(Boolean).map(s=>s.wr - 50));
    parts.push(['版本强度', wr(A) - wr(E), '双方英雄当前版本整体胜率（比 50% 高多少）的平均，我方减敌方']);
  }
  const sa = teamStyle(A), se = teamStyle(E);
  if(cfg.styleOn && sa && se) parts.push(['风格', styleEdge(sa.v, se.v)*MATCH_K.style, '阵容风格的猜拳关系：消耗克推进、推进克突进、突进克消耗（经验分）']);
  const full = (A.length + E.length) / (state.ally.length + state.enemy.length);
  const edge = parts.reduce((s,p)=>s+p[1], 0) * full;
  return {parts, full, win: Math.max(10, Math.min(90, 50 + edge)), sa, se};
}
const styleName = s => s.main >= 0 ? '偏' + D.STYLE_CN[s.main] : '混合';

/* ---------- 威能推荐：perks.js 里的经验规则 × 当前敌方阵容 / 我方阵容 / 地图 ---------- */
const PERK_RULES = window.OWPICK_PERKS || {};
const PERK_TRAITS = window.OWPICK_PERK_TRAITS || {};
const ARCH_KEYS = ['map_poke', 'map_brawl', 'map_dive'];
const PERK_CLOSE = 0.15;   // 同一级两个威能分差小于这个就算「均可」
function hasTrait(t, id){
  const T = PERK_TRAITS[t], h = H[id];
  return !!(T && h && (T.role ? h.role===T.role : (T.heroes||[]).includes(id)));
}
/** 条件 key 在当前局面下的值（敌我按人数，地图按 0 / ±1）和说明 */
function perkCond(key, ctx){
  const ally = key.startsWith('ally_'), t = ally ? key.slice(5) : key;
  if(PERK_TRAITS[t]){
    const hs = [...new Set(ally ? ctx.allies : ctx.enemies)].filter(id=>hasTrait(t, id));
    return [hs.length, hs.length ? `${ally?'我方':'对面'}${PERK_TRAITS[t].cn}：${hs.map(id=>H[id].cn).join('、')}` : ''];
  }
  const m = ctx.map; if(!m) return [0, ''];
  const ai = ARCH_KEYS.indexOf(key);
  if(ai >= 0){
    const v = (m.arch||[])[ai], d = v==null ? 0 : v >= 50.6 ? 1 : v <= 49.4 ? -1 : 0;
    return [d, d ? `${m.cn}${ARCH_CN[ai]}${d>0?'偏强':'偏弱'}` : ''];
  }
  return key===m.mode ? [1, `${MODE_CN[key]||key}图`] : [0, ''];
}
/** 每一级（小 / 大威能）各算一遍：[{tier, ps:[...], best, close}]；没有威能数据返回 null */
function perkPlan(id){
  const pk = D.heroPerks(id); if(!pk || !pk.length) return null;
  const state = st8();
  const rules = PERK_RULES[id] || {};
  const ctx = {
    enemies: state.enemy.map(s=>s.hero).filter(x=>H[x]),
    allies: state.ally.map(s=>s.hero).filter(x=>H[x] && x!==id),
    map: curMap(),
  };
  return ['minor', 'major'].map(tier=>{
    const ps = pk.filter(p=>p[0]===tier).map(p=>{
      const r = rules[p[1]], why = [];
      let score = r ? r[0] : null;
      if(r) for(const [k, w] of Object.entries(r[1]||{})){
        const [v, txt] = perkCond(k, ctx);
        if(v){ score += v*w; if(v*w > 0) why.push([v*w, txt]); }
      }
      return {en:p[1], cn:p[2], desc:p[3], icon:p[4], note:r ? r[2] : '', score, why:why.sort((a,b)=>b[0]-a[0]).map(x=>x[1])};
    });
    const sc = ps.filter(p=>p.score!=null);
    if(sc.length < 2) return {tier, ps, best:null, close:true};
    const best = sc.reduce((a,b)=>b.score > a.score ? b : a);
    const close = sc.every(p=>p===best || best.score - p.score < PERK_CLOSE);
    return {tier, ps, best, close};
  });
}
const TIER_CN = {minor:'2 级 · 小威能', major:'3 级 · 大威能'};
/** 悬浮窗用的威能精简版：{minor, major}，每级 {cn: 推荐的威能（差不多时为空）, close: 两个都行, why: 主要理由}；
   没有威能数据、或者两级都没有明确推荐（算不出 / 两个都行）时返回 null，悬浮窗就不占这一行 */
function perkBrief(id){
  const plan = perkPlan(id); if(!plan || !plan.some(t=>t.best && !t.close)) return null;
  const out = {};
  for(const t of plan) out[t.tier] = !t.best ? null : t.close ? {cn:'', close:true, why:''} : {cn:t.best.cn, close:false, why:t.best.why[0] || t.best.note || ''};
  return out;
}

// 只比较本次变化的敌方对位，抵消两人互换位置。
function swapImpact(){
  const mine = myHero();
  if(!mine || openingInfo()) return [];
  const changes = st8().enemy.filter(s=>H[s.swapFrom] && H[s.hero] && s.swapFrom!==s.hero && !s.kept);
  const before = changes.map(s=>s.swapFrom), after = changes.map(s=>s.hero);
  for(let i=before.length-1;i>=0;i--){
    const j = after.indexOf(before[i]);
    if(j>=0){ before.splice(i,1); after.splice(j,1); }
  }
  if(!after.length) return [];
  const value = id=>{
    const v=M(mine,id);
    return v==null ? null : v*roleWeightFor(mine,id);
  };
  const old = before.map(value), now = after.map(value);
  const sum = a=>a.reduce((x,y)=>x+y,0);
  const delta = sum(now)-sum(old);
  const effect = old.includes(null) || now.includes(null) ? '的对位数据不足，暂时无法比较'
    : Math.abs(delta)<SWAP_MIN ? '对位变化不大' : delta>0 ? '对位更有利' : '对位更吃力';
  const names = ids=>ids.map(id=>H[id].cn).join('、');
  const lines = ['对面 '+names(before)+' → '+names(after)+'，你的'+H[mine].cn+effect];
  for(const id of after){
    const {me,review}=OW.review.pair(mine,id);
    const hint=me && !me.stale ? me.reason : review?.reason;
    if(hint) lines.push(H[id].cn+' · '+hint.split(/[；。]/)[0]);
  }
  return lines;
}

/** 桌面版悬浮窗要显示的内容：选什么（按明确开关筛英雄池）、要不要换、重点针对谁、胜率、威能推荐（你在用的英雄和推荐的英雄）。
   n = 推荐几个（悬浮窗精简 3 个、详细 3 个加理由，主界面可以多要几个） */
function deskSummary(n=3){
  const state = st8();
  const ctx = recCtx(), mine = myHero();
  const needs = cfg.fill ? allyNeeds() : null;
  const personal = !mine ? prePickSelection() : null;
  const fallback = !mine && !D.is6() && ctx.opening ? {roles:cfg.role==='all'?null:[cfg.role],over:false} : null;
  const {roles, over} = personal || fallback || pickRoles(mine, needs);
  const usePool = !!cfg.poolOnly, poolEmpty = usePool && !Hs.poolIds().length;
  const evaluated=candidateHeroes(ctx,roles,!!mine||!!personal).map(h=>evalHero(h.id,ctx));
  const selection=openingRows(evaluated,ctx), rows=orderCandidates(selection.rows,ctx);
  ctx.openingMode=selection.mode;
  const fitRows=orderCandidates(evaluated.filter(r=>fitEligible(r,ctx)),ctx);
  const riskRows=orderCandidates(evaluated.filter(r=>riskEligible(r,ctx)),ctx);
  const names = list => list.map(p=>H[p[0]].cn);
  const summarize=r=>{
    const st = ctx.opening?r.st:heroStat(r.h.id);
    return {cn:r.h.cn, confirmed:r.confirmed, versionOpening:r.versionOpening, versionWr:r.versionOpening?r.st.wr:null, targetLabels:r.targets.map(id=>H[id].cn+'（'+r.strengths[id]+'）'), targets:r.targets.map(id=>H[id].cn), role:r.h.role, score:+r.score.toFixed(1), tier: st && st.t || '', cur: r.h.id === mine,
      games: Hs.famStats().games[r.h.id] || 0, pool: Hs.inPool(r.h.id),
      good: names(r.parts.filter(p=>p[1]>=.3 && r.partEvidence[p[0]].kind==='duel').sort((a,b)=>b[1]-a[1]).slice(0,2)),
      bad: names(r.parts.filter(p=>p[1]<=-.3 && r.partEvidence[p[0]].kind==='duel').sort((a,b)=>a[1]-b[1]).slice(0,1)),
      statsGood: names(r.parts.filter(p=>p[1]>=.3 && r.partEvidence[p[0]].kind!=='duel' && r.partEvidence[p[0]].kind!=='mixed').sort((a,b)=>b[1]-a[1]).slice(0,2)),
      statsBad: names(r.parts.filter(p=>p[1]<=-.3 && r.partEvidence[p[0]].kind!=='duel' && r.partEvidence[p[0]].kind!=='mixed').sort((a,b)=>a[1]-b[1]).slice(0,1)),
      mixed: r.parts.filter(p=>r.partEvidence[p[0]].kind==='mixed' && Math.abs(r.partEvidence[p[0]].raw)>=2)
        .sort((a,b)=>Math.abs(r.partEvidence[b[0]].raw)-Math.abs(r.partEvidence[a[0]].raw)).slice(0,1).map(p=>H[p[0]].cn),
      mechanics: r.mechanics.filter(p=>!p[1].stale).sort((a,b)=>Math.abs(b[1].score)-Math.abs(a[1].score)).slice(0,2)
        .map(([e,m])=>({cn:H[e].cn, positive:m.direction>0, kind:m.kind, reason:m.reason, reviewed:m.reviewed})),
      risks:r.risks.map(x=>x.text+(x.heroes?.length?'：'+x.heroes.map(id=>H[id].cn).join('、'):'')), prioritized:r.prioritized.map(id=>H[id].cn), teamDelta:r.teamDelta, teamCompared:r.teamCompared, conditions:Object.entries(r.conditions||{}).map(([e,c])=>H[e].cn+'：'+c.reason), mapSource:r.mapSource?.source||'', experience:r.experience, rankBoost:r.rankAdjusted?r.rankBoost:null, reliabilityPreferred:!!r.reliabilityPreferred, confidence:r.confidence, coverage:r.coverage, unknown:r.unknown.map(id=>H[id].cn),
      sources:Object.entries(r.reviews).filter(([,v])=>v.tier>=2).map(([e,v])=>v.label+' '+(v.score>0?'优 ':'劣 ')+H[e].cn),
      mechanicOnly: !r.statKnown && !r.experience && !!r.mechanics.some(p=>!p[1].stale),
      map: r.mb ? +r.mb.toFixed(1) : 0,
      duo: r.duo.length && Math.abs(r.db) >= 0.5 ? {mates: r.duo.map(p=>H[p[0]].cn), v: +r.db.toFixed(1)} : null,
      // 开局推荐的理由：和哪些队友搭（同队多赢 0.8 个百分点以上）、和队友打法合不合
      syn: names(r.syn.filter(p=>p[1] >= 0.8).sort((a,b)=>b[1]-a[1]).slice(0,2)),
      fit: r.af >= 0.3 && r.am >= 0 ? D.STYLE_SHORT[r.am] : '',
      perks: perkBrief(r.h.id)};
  };
  const picks=rows.slice(0,n).map(summarize), fitPicks=fitRows.slice(0,Math.min(n,3)).map(summarize), riskPicks=riskRows.slice(0,Math.min(n,3)).map(summarize);
  let swap = null;
  if(mine && (ctx.enemies.length || ctx.opening)){
    const plan=swapPlan(ctx), {cur,best,diff:d,bestType}=plan;
    swap = !best && plan.riskAlts.length ? {kind:'stay',text:'暂无低风险首选，可查看风险备选，不建议盲目换人'}
      : !best && usePool ? {kind:'stay',text:Hs.poolIds().length ? '当前英雄池中没有合适的换人选择' : '英雄池为空，请先添加会玩的英雄'}
      : !best && plan.mapOpening ? {kind:'stay',text:'当前没有其他本图胜率明显提高的候选'}
      : !best && plan.openingMode==='none' ? {kind:'stay',text:'暂无突出地图或可信版本强势候选'}
      : !best ? {kind:'stay',text:ctx.opening ? '当前没有其他合适的开局候选' : '暂无明显克制或阵容适配的换人选择'}
      : over ? {kind:'go',text:`队友已经有够多${ROLE_CN[H[mine].role]}了，建议改玩 ${best.h.cn}`}
      : !cur.known ? {kind:'stay',text:`${H[mine].cn} 暂时没有克制数据`}
      : plan.comparisonUnknown ? {kind:'stay',type:'version',text:`版本强势参考：${best.h.cn}（${best.st.wr.toFixed(1)}%）；当前英雄缺少同模式强度数据，暂不建议盲目换人`}
      : bestType==='version' ? {kind:plan.kind==='go'?'go':'stay',type:'version',text:plan.kind==='go'?`版本强势：建议尝试 ${best.h.cn}（整体胜率 ${best.st.wr.toFixed(1)}%，非克制）`:`版本强势：${best.h.cn}（${best.st.wr.toFixed(1)}%），与现在差别不足时按手感来`}
      : plan.kind==='go' ? {kind:'go',type:bestType,text:bestType==='fallback'?`可尝试换 ${best.h.cn} 缓解劣势（+${d.toFixed(1)}，非明确克制）`:bestType==='fit'?`阵容适配：可尝试 ${best.h.cn}（+${d.toFixed(1)}，非明确克制）`:`${best.confidence==='低'?'可尝试换成':'建议换成'} ${best.h.cn}（+${d.toFixed(1)}）`}
      : d>0 ? {kind:'stay',text:best.coverage<.5&&!ctx.opening?`证据有限，${best.h.cn} 高 ${d.toFixed(1)} 分，暂按手感来`:`${H[mine].cn} 和最好的只差 ${d.toFixed(1)} 分，按手感来`}
      : {kind:'stay',text:`不用换，${H[mine].cn} 就是最合适的`};
    if(best && !ctx.opening && ((best.confidence==='低'&&!swap.text.includes('证据有限'))||ctx.enemies.length<cfg.slots)) swap.text+=' · '+[best.confidence==='低'&&!swap.text.includes('证据有限')?'证据有限':'',ctx.enemies.length<cfg.slots?'仅识别 '+ctx.enemies.length+'/'+cfg.slots:''].filter(Boolean).join('，');
  }
  // 威胁最大的敌人：对我方每个人的克制分之和
  const allies = state.ally.map(s=>s.hero).filter(x=>H[x]);
  let focus = null;
  if(allies.length) for(const e of new Set(ctx.enemies)){
    let t = 0; const hits = [];
    for(const a of allies){ const v = M(e, a); if(v!=null){ t += v; if(v >= 2) hits.push(a); } }
    if(t >= 3 && (!focus || t > focus.t)) focus = {t, cn:H[e].cn, hits: hits.map(a=>H[a].cn)};
  }
  const m = matchup();
  return {
    mode: cfg.slots, map: curMap() ? curMap().cn : '', win: m && !ctx.opening ? Math.round(m.win) : null,
    mapOpening:selection.mode==='map', openingMode:selection.mode, opening: ctx.opening ? openingText(ctx.opening) : '', waitingForEnemy:ctx.waitingForEnemy,
    enemies: ctx.enemies.map(e=>({cn:H[e].cn, role:H[e].role})),
    me: mine ? {cn:H[mine].cn, role:H[mine].role, perks: perkBrief(mine)} : null,
    roleCn: rolesCn(roles), prePickRole:personal ? roles[0] : '', usePool, poolEmpty, picks, fitPicks, riskPicks, swap, impact:swapImpact(), rankAdvice:ctx.opening ? null : rankAdvice(rows.slice(0,n)), rankAdjustment:ctx.opening?'':D.rankAdjustmentText(),
    focus: focus && {cn:focus.cn, hits:focus.hits},
    check: state.ally.concat(state.enemy).filter(OW.session.needsCheck).length,
    famN: Hs.famStats().n,
    dataAge: D.dataAge(),   // 克制数据是几天前的（悬浮窗超过 3 天提醒一句），没有日期为 null
  };
}

OW.recommend = {
  SYN_W, TIER_W, STYLE_W, DUO_W, SWAP_MIN, LOW_COVERAGE_SWAP_MIN, orderCandidates, swapThreshold, MATCH_K, PERK_CLOSE, TIER_CN, PERK_RULES, PERK_TRAITS,
  allyNeeds, tankW, roleW, roleWeightFor, myHero, prePickRole, recCtx, evalHero, recList, fitEligible, riskEligible, teamMatrix, teamWeight, teamRiskAudit, sharedImprovement, rankAdvice, recSubText, useMapText, threats, swapPlan, swapImpact,
  OPEN_SEC, FIT_W, openingInfo, openingText, styleFit,
  teamSynSum, teamDuo, matchup, styleName, hasTrait, perkCond, perkPlan, perkBrief, deskSummary,
};
})();
