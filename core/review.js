// 两站交叉核对结论，非原始评分。保留共识、单站方向和无方向的分歧，详见 docs/分段位验证.md。
'use strict';
(function(){
  const date = '2026-12-29';
  // 仅有评分而两侧说明都为空的来源不投票。保留其他来源独立支持的方向。
  const good = {
    "ana": ["bastion", "doomfist", "hazard", "mauga", "ramattra", "roadhog", "wrecking-ball"],
    "anran": ["ana"],
    "ashe": ["cassidy", "echo", "jetpack-cat", "junkrat", "juno", "pharah", "torbjorn", "zarya"],
    "baptiste": ["pharah"],
    "bastion": ["brigitte", "dmon", "domina", "reinhardt", "winston"],
    "brigitte": ["dva", "genji", "shion", "tracer"],
    "cassidy": ["anran", "echo", "jetpack-cat", "lucio", "mercy", "pharah", "shion", "sierra", "tracer", "vendetta"],
    "doctrine": ["roadhog"],
    "doomfist": ["widowmaker"],
    "dva": ["echo", "emre", "freja", "hanzo", "illari", "junkrat", "juno", "kiriko", "mercy", "pharah", "sierra", "sojourn", "soldier-76", "widowmaker", "zenyatta"],
    "echo": ["brigitte", "dmon", "doomfist", "mei", "mizuki", "reaper", "vendetta", "venture"],
    "emre": ["jetpack-cat", "pharah"],
    "freja": ["brigitte"],
    "genji": ["ana", "ashe", "bastion", "doctrine", "emre", "hanzo", "sojourn", "soldier-76", "widowmaker", "zenyatta"],
    "hanzo": ["bastion", "cassidy"],
    "hazard": ["widowmaker"],
    "illari": ["pharah"],
    "jetpack-cat": ["dmon", "reinhardt"],
    "junker-queen": ["winston"],
    "junkrat": ["brigitte", "reinhardt"],
    "juno": ["jetpack-cat", "mei", "pharah"],
    "kiriko": ["ana", "anran", "junker-queen"],
    "lifeweaver": ["zarya"],
    "lucio": ["doctrine"],
    "mauga": ["doomfist", "hazard", "winston", "wrecking-ball"],
    "mei": ["dva", "genji", "venture"],
    "moira": ["anran", "genji", "lucio", "sierra", "sigma", "tracer"],
    "orisa": ["doomfist", "hazard", "junker-queen", "ramattra", "vendetta"],
    "pharah": ["brigitte", "dmon", "doomfist", "junker-queen", "junkrat", "mei", "mizuki", "reaper", "reinhardt", "symmetra", "torbjorn", "vendetta", "venture"],
    "ramattra": ["brigitte", "dmon", "domina", "reinhardt", "winston"],
    "reaper": ["anran", "domina", "roadhog", "winston"],
    "roadhog": ["doomfist", "moira", "winston", "wrecking-ball"],
    "sigma": ["bastion", "hanzo", "hazard", "mauga"],
    "sojourn": ["mauga"],
    "soldier-76": ["echo", "jetpack-cat", "juno", "pharah"],
    "sombra": ["ana", "baptiste", "bastion", "doctrine", "junker-queen", "mauga", "sigma", "wrecking-ball"],
    "symmetra": ["domina", "dva", "genji", "sigma", "tracer"],
    "torbjorn": ["dmon", "reinhardt", "tracer", "winston"],
    "tracer": ["ana", "ashe", "bastion", "doctrine", "hanzo", "sigma", "sombra", "widowmaker", "zenyatta"],
    "vendetta": ["doctrine", "domina", "emre", "lifeweaver"],
    "venture": ["widowmaker"],
    "widowmaker": ["ashe", "bastion", "cassidy", "echo", "emre", "illari", "jetpack-cat", "junker-queen", "junkrat", "juno", "mei", "mercy", "pharah", "zarya", "zenyatta"],
    "winston": ["ana", "ashe", "doctrine", "domina", "emre", "genji", "hanzo", "illari", "juno", "lifeweaver", "sierra", "sigma", "soldier-76", "sombra", "widowmaker", "zenyatta"],
    "wrecking-ball": ["ashe", "hanzo", "widowmaker"],
    "wuyang": ["symmetra"],
    "zarya": ["anran", "dva", "genji", "orisa", "sigma"],
    "zenyatta": ["hazard", "mauga", "orisa", "ramattra", "roadhog"],
  };
  const single = {
    "ana": ["junker-queen", "mercy", "moira", "reaper", "reinhardt", "shion"],
    "anran": ["doctrine", "doomfist", "emre", "genji", "illari", "sigma", "widowmaker"],
    "ashe": ["bastion", "brigitte", "domina", "junker-queen", "mei", "mercy", "moira", "reaper", "roadhog", "sierra", "soldier-76", "symmetra"],
    "baptiste": ["bastion", "dmon", "echo", "jetpack-cat", "junkrat", "mercy", "roadhog"],
    "bastion": ["jetpack-cat", "mercy", "orisa", "pharah", "roadhog", "zarya"],
    "brigitte": ["anran", "doomfist", "reaper", "sigma", "winston", "wrecking-ball"],
    "cassidy": ["doomfist", "junkrat", "juno", "moira", "reaper", "symmetra", "venture", "winston", "wrecking-ball", "zarya"],
    "dmon": ["anran", "brigitte", "cassidy", "doctrine", "domina", "dva", "kiriko", "mercy", "moira", "shion", "sigma", "widowmaker", "zarya"],
    "doctrine": ["echo", "jetpack-cat", "junkrat", "lifeweaver", "mercy", "pharah", "ramattra", "reinhardt", "zarya"],
    "domina": ["doomfist", "genji", "jetpack-cat", "mercy", "pharah", "roadhog", "torbjorn", "wrecking-ball"],
    "doomfist": ["ashe", "bastion", "doctrine", "zenyatta"],
    "dva": ["ana", "ashe", "baptiste", "doctrine", "hazard", "jetpack-cat", "lifeweaver", "mauga", "orisa", "shion", "sombra", "torbjorn", "venture", "wuyang"],
    "echo": ["bastion", "hanzo", "hazard", "junker-queen", "junkrat", "pharah", "ramattra", "reinhardt", "symmetra", "torbjorn", "tracer", "wrecking-ball", "wuyang"],
    "emre": ["bastion", "echo", "junkrat", "mei", "roadhog"],
    "freja": ["ana", "bastion", "junkrat", "mei", "pharah", "reaper", "roadhog", "symmetra", "torbjorn", "venture", "zenyatta"],
    "genji": ["baptiste", "freja", "illari", "kiriko", "lifeweaver", "mizuki", "sierra", "sigma", "wuyang"],
    "hanzo": ["ana", "ashe", "baptiste", "illari", "mauga", "mei", "mizuki", "roadhog", "sombra", "symmetra", "torbjorn", "zarya", "zenyatta"],
    "hazard": ["ashe", "genji", "hanzo", "shion"],
    "illari": ["ashe", "echo", "freja", "mercy", "reaper", "tracer"],
    "jetpack-cat": ["anran", "brigitte", "doomfist", "junker-queen", "junkrat", "mei", "mizuki", "pharah", "reaper", "symmetra", "vendetta", "wrecking-ball"],
    "junker-queen": ["cassidy", "dva"],
    "junkrat": ["doomfist", "junker-queen", "shion", "symmetra", "torbjorn", "tracer", "vendetta"],
    "juno": ["anran", "doomfist", "echo", "hanzo", "junkrat", "mercy", "reinhardt", "zenyatta"],
    "kiriko": ["ashe", "doctrine", "mauga", "mei", "roadhog", "sierra", "sombra", "widowmaker"],
    "lifeweaver": ["dmon", "roadhog"],
    "lucio": ["ana", "ashe", "domina", "freja", "genji", "hanzo", "junker-queen", "reinhardt", "sigma", "widowmaker", "zenyatta"],
    "mauga": ["brigitte", "dmon", "jetpack-cat", "junkrat", "juno", "lifeweaver", "lucio", "mercy", "pharah", "ramattra", "reinhardt", "roadhog"],
    "mei": ["anran", "dmon", "domina", "doomfist", "junker-queen", "orisa", "shion", "tracer", "vendetta", "zarya"],
    "mercy": ["anran", "junker-queen", "junkrat", "mei", "reaper"],
    "mizuki": ["doomfist", "dva", "junker-queen", "junkrat", "mauga", "reinhardt", "vendetta"],
    "moira": ["doomfist", "dva", "echo", "juno", "shion", "sombra", "wrecking-ball"],
    "orisa": ["anran", "reinhardt", "roadhog", "torbjorn", "winston", "wrecking-ball"],
    "pharah": ["anran", "genji", "hanzo", "hazard", "kiriko", "lifeweaver", "ramattra", "tracer", "winston", "wrecking-ball", "zenyatta"],
    "ramattra": ["dva", "sigma", "torbjorn"],
    "reaper": ["bastion", "dmon", "lifeweaver", "mauga", "orisa", "sombra", "zenyatta"],
    "reinhardt": ["brigitte", "cassidy", "dmon", "domina", "hazard", "sigma", "venture", "zarya"],
    "roadhog": ["anran", "cassidy", "dva", "hazard", "shion", "symmetra", "vendetta"],
    "shion": ["echo", "illari", "mercy", "pharah", "sigma", "widowmaker", "zenyatta"],
    "sierra": ["doomfist", "echo", "mauga", "pharah", "roadhog"],
    "sigma": ["ana", "cassidy", "doctrine", "emre", "freja", "junkrat", "orisa", "sierra", "soldier-76", "torbjorn", "wuyang", "zenyatta"],
    "sojourn": ["bastion", "cassidy", "domina", "illari", "jetpack-cat", "roadhog", "torbjorn"],
    "soldier-76": ["freja", "junkrat", "lucio", "mercy", "sierra", "zarya"],
    "sombra": ["anran", "ashe", "domina", "emre", "hazard", "illari", "lifeweaver", "mei", "reinhardt", "roadhog", "symmetra", "widowmaker", "zenyatta"],
    "symmetra": ["anran", "brigitte", "dmon", "moira", "orisa", "reaper", "reinhardt", "shion", "vendetta", "venture", "wrecking-ball"],
    "torbjorn": ["brigitte", "doomfist", "genji", "hazard", "lucio", "moira", "reaper", "shion", "venture", "wrecking-ball"],
    "tracer": ["domina", "juno", "kiriko", "lifeweaver", "sojourn"],
    "vendetta": ["ashe", "hanzo", "kiriko", "sigma", "soldier-76", "widowmaker", "zenyatta"],
    "venture": ["ana", "ashe", "emre", "lifeweaver", "sigma", "soldier-76", "zenyatta"],
    "widowmaker": ["ana", "baptiste", "brigitte", "domina", "freja", "hanzo", "mizuki", "moira", "reaper", "reinhardt", "sierra", "sojourn", "soldier-76", "symmetra", "torbjorn"],
    "winston": ["anran", "baptiste", "freja", "kiriko", "lucio", "mercy", "shion", "sojourn", "wuyang", "zarya"],
    "wrecking-ball": ["anran", "doctrine", "emre", "genji", "lifeweaver", "mercy", "sojourn", "wuyang"],
    "wuyang": ["ana", "bastion", "brigitte", "cassidy", "mei", "ramattra", "reinhardt", "torbjorn"],
    "zarya": ["ana", "domina", "echo", "freja", "hazard", "junker-queen", "junkrat", "juno", "pharah", "shion", "sierra", "symmetra", "torbjorn", "wuyang"],
    "zenyatta": ["dmon", "reinhardt"],
  };
  const split = new Set([
    "ana|dmon",
    "ana|vendetta",
    "anran|baptiste",
    "cassidy|freja",
    "doomfist|lifeweaver",
    "doomfist|wuyang",
    "kiriko|venture",
    "mercy|tracer",
    "shion|tracer",
    "sojourn|zarya",
    "sombra|torbjorn"
]);
  // 公开说明重复提到的作战条件。无方向，不改变判断或权重。
  const conditions=new Map();
  for(const [hint,keys] of [
    ['观察腾空时有多久暴露在枪线内，提前看落点附近的掩体。', 'anran|jetpack-cat anran|juno anran|mercy anran|pharah ashe|echo ashe|jetpack-cat ashe|junkrat ashe|juno ashe|mercy ashe|pharah baptiste|jetpack-cat baptiste|junkrat baptiste|mercy bastion|jetpack-cat brigitte|echo brigitte|jetpack-cat brigitte|pharah cassidy|echo cassidy|jetpack-cat cassidy|junkrat cassidy|juno cassidy|mercy cassidy|pharah dmon|echo dmon|jetpack-cat dmon|mercy dmon|pharah doctrine|jetpack-cat doctrine|junkrat doctrine|mercy doctrine|pharah domina|jetpack-cat domina|mercy domina|pharah doomfist|echo doomfist|jetpack-cat doomfist|junkrat doomfist|juno doomfist|pharah dva|echo dva|jetpack-cat dva|juno dva|mercy dva|pharah echo|emre echo|hanzo echo|hazard echo|junker-queen echo|juno echo|mei echo|mizuki echo|pharah echo|reaper echo|reinhardt echo|shion echo|torbjorn echo|tracer echo|vendetta echo|venture echo|wrecking-ball emre|jetpack-cat emre|junkrat emre|pharah freja|junkrat freja|torbjorn genji|pharah hanzo|juno hanzo|pharah hazard|pharah illari|mercy jetpack-cat|junker-queen jetpack-cat|junkrat jetpack-cat|juno jetpack-cat|mei jetpack-cat|mizuki jetpack-cat|pharah jetpack-cat|reaper jetpack-cat|reinhardt jetpack-cat|soldier-76 jetpack-cat|symmetra jetpack-cat|vendetta jetpack-cat|widowmaker junker-queen|junkrat junker-queen|mercy junker-queen|pharah junkrat|juno junkrat|mauga junkrat|mercy junkrat|pharah junkrat|soldier-76 junkrat|widowmaker juno|mauga juno|mei juno|mercy juno|pharah juno|reinhardt juno|widowmaker juno|zenyatta kiriko|pharah mauga|mercy mauga|pharah mei|mercy mei|pharah mercy|reaper mercy|soldier-76 mercy|tracer mercy|widowmaker mizuki|pharah pharah|reaper pharah|reinhardt pharah|shion pharah|symmetra pharah|torbjorn pharah|tracer pharah|vendetta pharah|venture pharah|wrecking-ball pharah|zenyatta'],
    ['看屏障的位置和剩余时间，避免关键技能被挡。', 'ana|dmon ana|hazard ana|sigma ana|winston anran|brigitte anran|doomfist ashe|domina ashe|winston ashe|zarya bastion|dmon bastion|domina bastion|reinhardt bastion|winston bastion|zarya brigitte|dmon brigitte|ramattra brigitte|shion brigitte|sigma brigitte|symmetra brigitte|winston cassidy|dmon dmon|ramattra dmon|sigma dmon|zarya doctrine|zarya domina|ramattra domina|reinhardt domina|winston domina|zarya doomfist|mauga dva|zarya echo|zarya freja|winston freja|zarya hanzo|winston hazard|mauga hazard|zarya hazard|zenyatta illari|winston junker-queen|zarya junkrat|zarya juno|zarya lifeweaver|zarya mauga|reinhardt mauga|winston pharah|zarya ramattra|reinhardt ramattra|winston ramattra|wuyang reaper|winston reinhardt|sigma reinhardt|sombra reinhardt|symmetra reinhardt|torbjorn roadhog|zenyatta shion|zarya sierra|sigma sierra|winston sierra|zarya sigma|soldier-76 sigma|symmetra sigma|winston sigma|wuyang sigma|zarya sojourn|zarya sombra|symmetra symmetra|zarya torbjorn|winston torbjorn|zarya widowmaker|zarya winston|zarya wuyang|zarya'],
    ['区分光束与弹道攻击，先确认光束的有效距离。', 'cassidy|symmetra dva|mei dva|symmetra genji|mei genji|symmetra genji|zarya hanzo|symmetra reinhardt|zarya'],
    ['注意拦截或反弹的持续时间，别把关键技能交在防御窗口里。', 'ana|dva ana|genji anran|genji ashe|dva ashe|sierra bastion|genji brigitte|dva doomfist|widowmaker dva|freja dva|hanzo dva|illari dva|junkrat dva|sojourn dva|soldier-76 dva|sombra dva|widowmaker dva|zenyatta genji|hanzo genji|sojourn genji|widowmaker genji|winston hanzo|vendetta orisa|zarya roadhog|winston sigma|vendetta'],
    ['注意短时间爆发，过空地前先确认下一处掩体。', 'ana|bastion anran|orisa ashe|bastion ashe|hanzo ashe|widowmaker baptiste|echo baptiste|hanzo baptiste|widowmaker bastion|echo bastion|emre bastion|hanzo bastion|wuyang cassidy|hanzo doctrine|echo doctrine|wrecking-ball emre|roadhog emre|widowmaker hanzo|illari hanzo|lucio hanzo|mei hanzo|roadhog hazard|roadhog hazard|widowmaker illari|widowmaker mauga|reaper mauga|roadhog mauga|sojourn mei|venture reaper|roadhog roadhog|shion roadhog|sierra roadhog|sojourn shion|torbjorn'],
    ['先看负面效果能否被解除，再决定何时交关键技能。', 'ana|anran anran|kiriko anran|mei anran|moira anran|reaper anran|zarya ashe|kiriko ashe|tracer ashe|venture kiriko|sierra kiriko|venture moira|sierra'],
    ['看掩体能否切断对方视野。', 'doomfist|sierra'],
    ['留意治疗能否跟上伤害，以及禁疗或自保技能是否可用。', 'ana|kiriko ana|roadhog ana|sombra ana|zarya domina|roadhog illari|reaper junker-queen|kiriko junker-queen|sombra mei|zarya shion|winston'],
    ['先确认接近目标的路线，以及交完位移后能否安全撤离。', 'ana|freja ana|hanzo ana|vendetta ana|venture ana|widowmaker ana|wuyang anran|cassidy anran|doctrine anran|sigma ashe|hazard ashe|wrecking-ball cassidy|moira cassidy|reaper cassidy|sierra cassidy|tracer cassidy|vendetta cassidy|venture cassidy|wrecking-ball dmon|doctrine dmon|kiriko dmon|mei dmon|moira dmon|shion dmon|symmetra doctrine|dva doctrine|genji doctrine|sombra doctrine|tracer doctrine|vendetta doctrine|winston domina|mei domina|widowmaker doomfist|mei dva|emre dva|kiriko dva|mizuki dva|sierra emre|mei emre|wrecking-ball freja|zenyatta genji|moira genji|sigma genji|torbjorn hanzo|hazard hanzo|wrecking-ball hanzo|zenyatta hazard|orisa hazard|sombra hazard|torbjorn lifeweaver|winston mei|vendetta mei|widowmaker mercy|shion moira|sigma moira|wrecking-ball orisa|sigma orisa|winston orisa|wrecking-ball pharah|winston roadhog|sombra roadhog|vendetta roadhog|wrecking-ball shion|sigma shion|zenyatta sigma|tracer sigma|venture soldier-76|winston sombra|tracer sombra|winston symmetra|vendetta symmetra|venture torbjorn|tracer torbjorn|venture torbjorn|wrecking-ball vendetta|zenyatta venture|zenyatta widowmaker|winston widowmaker|wrecking-ball widowmaker|zenyatta winston|zenyatta'],
    ['先看交战距离，贴身与远距离的优势可能相反。', 'ana|tracer anran|widowmaker ashe|brigitte ashe|cassidy ashe|genji ashe|illari ashe|roadhog baptiste|dmon brigitte|freja brigitte|junkrat brigitte|mauga brigitte|widowmaker brigitte|wuyang dmon|lifeweaver dmon|reaper dmon|reinhardt doctrine|reinhardt doctrine|roadhog domina|lucio domina|reaper domina|tracer domina|vendetta doomfist|torbjorn freja|reaper freja|venture genji|lifeweaver genji|soldier-76 genji|zenyatta illari|tracer junker-queen|mizuki junker-queen|orisa junkrat|reinhardt lifeweaver|reaper lifeweaver|vendetta lifeweaver|venture lucio|sigma mizuki|reinhardt mizuki|vendetta orisa|ramattra reaper|zenyatta reinhardt|wuyang sombra|torbjorn tracer|zenyatta'],
    ['留意位移或持续施法被打断的时机。', 'ashe|lucio brigitte|doomfist doomfist|orisa genji|lucio junker-queen|lucio lucio|reinhardt mauga|sigma'],
  ]){
    for(const key of keys.split(' ')) conditions.set(key.split('|').sort().join('|'),hint);
  }
  function status(a,b){
    const D = window.OW.data;
    if(a===b || !D.H[a] || !D.H[b]) return 'unknown';
    const result = good[a]?.includes(b) ? 'good' : good[b]?.includes(a) ? 'bad' :
      single[a]?.includes(b) ? 'singleGood' : single[b]?.includes(a) ? 'singleBad' :
      split.has([a,b].sort().join('|')) ? 'split' : 'unknown';
    if(result==='unknown') return result;
    if([a,b].some(id=>D.modePatches(id).some(p=>p.k==='balance' && p.d>date))) return 'stale';
    return result;
  }
  // 两站决定经验方向，技能理由与经验只取一次，统计最后微调。
  const neutralBelow=.5;
  function assess(a,b,ev=window.OW.data.counterEvidence(a,b),me=window.OW.data.mechanicalEvidence(a,b)){
    const state=status(a,b);
    if(state==='unknown'||state==='stale') return null;
    const rule=me && !me.stale ? me : null;
    const stats=!ev ? '暂无对位统计' : ev.kind==='mixed' ? '仅有团战关联' :
      Math.abs(ev.score)<neutralBelow ? '统计差异很小，按中性处理' : '统计偏向'+(ev.score>0?'本方':'对手');
    const why=rule ? '机制'+(rule.direction>0?'偏向本方':'偏向对手')+' · '+rule.reason : (conditions.get([a,b].sort().join('|'))||'');
    if(state==='split') return {state,score:0,label:'两站分歧',reason:[stats,why].filter(Boolean).join('，')};
    const low=state.startsWith('single');
    const direction=state==='good'||state==='singleGood'?1:-1;
    const conflict=!!ev && ev.raw*direction<0;
    const score=direction*(low ? 1 : 2.1);
    return {state,score,conflict,label:low?'单站参考':'两站一致',reason:why};
  }
  function pair(a,b){
    const D=window.OW.data, ev=D.counterEvidence(a,b), me=D.mechanicalEvidence(a,b);
    const review=assess(a,b,ev,me);
    const base=review?.score??0, rule=me?.score??0;
    // 有方向时只保留超出经验值的同向机制分。方向冲突不作双重判断。
    const mechanic=!base ? rule : rule*base>0 ? Math.sign(rule)*Math.max(0,Math.abs(rule)-Math.abs(base)) : 0;
    const primary=base+mechanic;
    const limit=primary ? Math.min(.4,Math.abs(primary)/2) : ev?.duel!=null ? .8 : Infinity;
    // 只过滤缺少经验和机制支持的微弱统计倾向，不改变有依据的对位。
    const stat=ev && (primary || Math.abs(ev.score)>=neutralBelow)
      ? Math.max(-limit,Math.min(limit,ev.score)) : 0;
    const score=ev || primary ? primary+stat : null;
    // 纯统计、仅有一条普通评价、两站分歧均不能单独触发推荐。
    const clear=score>=1 && review?.state!=='split' && (
      review?.state==='good' || rule>0 ||
      (review?.state==='singleGood' && ev?.kind==='duel' && stat>=.3)
    );
    return {ev,me,review,mechanic,experience:base,stat,score,clear};
  }
  window.OW.review = {date,status,assess,pair};
})();
