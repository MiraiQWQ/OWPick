// 两站交叉核对结论，非原始评分。保留共识、单站方向和无方向的分歧，详见 docs/分段位验证.md。
'use strict';
(function(){
  const date = '2026-12-29';
  const good = {
    "ana": ["bastion", "doomfist", "hazard", "mauga", "ramattra", "roadhog", "wrecking-ball"],
    "anran": ["ana"],
    "ashe": ["cassidy", "echo", "jetpack-cat", "junkrat", "juno", "pharah", "torbjorn", "zarya"],
    "baptiste": ["pharah", "roadhog"],
    "bastion": ["brigitte", "dmon", "domina", "reinhardt", "roadhog", "winston"],
    "brigitte": ["dva", "genji", "shion", "tracer", "wrecking-ball"],
    "cassidy": ["anran", "echo", "jetpack-cat", "lucio", "mercy", "pharah", "shion", "sierra", "tracer", "vendetta", "zarya"],
    "dmon": ["widowmaker"],
    "doctrine": ["ramattra", "roadhog"],
    "doomfist": ["ashe", "widowmaker"],
    "dva": ["echo", "emre", "freja", "hanzo", "hazard", "illari", "junkrat", "juno", "kiriko", "lifeweaver", "mercy", "pharah", "shion", "sierra", "sojourn", "soldier-76", "widowmaker", "wuyang", "zenyatta"],
    "echo": ["brigitte", "dmon", "doomfist", "junkrat", "mei", "mizuki", "reaper", "vendetta", "venture"],
    "emre": ["jetpack-cat", "pharah"],
    "freja": ["brigitte", "pharah"],
    "genji": ["ana", "ashe", "bastion", "doctrine", "emre", "freja", "hanzo", "sierra", "sojourn", "soldier-76", "widowmaker", "zenyatta"],
    "hanzo": ["bastion", "cassidy", "sombra"],
    "hazard": ["widowmaker"],
    "illari": ["pharah"],
    "jetpack-cat": ["dmon", "reinhardt"],
    "junker-queen": ["winston"],
    "junkrat": ["brigitte", "reinhardt"],
    "juno": ["jetpack-cat", "mei", "pharah"],
    "kiriko": ["ana", "anran", "doctrine", "junker-queen", "mauga"],
    "lifeweaver": ["roadhog", "zarya"],
    "lucio": ["doctrine"],
    "mauga": ["dmon", "doomfist", "hazard", "ramattra", "winston", "wrecking-ball"],
    "mei": ["dva", "genji", "junker-queen", "venture"],
    "moira": ["anran", "genji", "lucio", "sierra", "sigma", "sombra", "tracer"],
    "orisa": ["doomfist", "hazard", "junker-queen", "ramattra", "vendetta"],
    "pharah": ["brigitte", "dmon", "doomfist", "junker-queen", "junkrat", "mei", "mizuki", "ramattra", "reaper", "reinhardt", "symmetra", "torbjorn", "vendetta", "venture"],
    "ramattra": ["brigitte", "dmon", "domina", "reinhardt", "sigma", "winston"],
    "reaper": ["anran", "domina", "orisa", "roadhog", "winston"],
    "roadhog": ["doomfist", "moira", "winston", "wrecking-ball"],
    "shion": ["widowmaker"],
    "sigma": ["bastion", "freja", "hanzo", "hazard", "mauga"],
    "sojourn": ["cassidy", "mauga"],
    "soldier-76": ["echo", "jetpack-cat", "juno", "lucio", "pharah"],
    "sombra": ["ana", "baptiste", "bastion", "doctrine", "junker-queen", "mauga", "sigma", "wrecking-ball"],
    "symmetra": ["domina", "dva", "genji", "orisa", "sigma", "tracer", "wrecking-ball"],
    "torbjorn": ["dmon", "lucio", "reinhardt", "tracer", "winston"],
    "tracer": ["ana", "ashe", "bastion", "doctrine", "hanzo", "juno", "lifeweaver", "sigma", "sombra", "widowmaker", "zenyatta"],
    "vendetta": ["doctrine", "domina", "emre", "lifeweaver"],
    "venture": ["widowmaker"],
    "widowmaker": ["ashe", "bastion", "cassidy", "echo", "emre", "illari", "jetpack-cat", "junker-queen", "junkrat", "juno", "mei", "mercy", "pharah", "sierra", "sojourn", "soldier-76", "torbjorn", "zarya", "zenyatta"],
    "winston": ["ana", "ashe", "doctrine", "domina", "emre", "genji", "hanzo", "illari", "juno", "kiriko", "lifeweaver", "mercy", "sierra", "sigma", "sojourn", "soldier-76", "sombra", "widowmaker", "wuyang", "zenyatta"],
    "wrecking-ball": ["ashe", "hanzo", "lifeweaver", "sojourn", "widowmaker", "wuyang"],
    "wuyang": ["symmetra"],
    "zarya": ["anran", "dva", "genji", "orisa", "sigma"],
    "zenyatta": ["hazard", "mauga", "orisa", "ramattra", "reinhardt", "roadhog"],
  };
  // 合并两个来源后仅有一个明确方向的对位。不保存网站评分或评语。
  const single = {
    "ana": ["brigitte", "doctrine", "junker-queen", "mei", "mercy", "orisa", "pharah", "reinhardt", "shion", "torbjorn"],
    "anran": ["doctrine", "doomfist", "emre", "genji", "illari", "sierra", "sigma", "widowmaker", "zenyatta"],
    "ashe": ["ana", "bastion", "brigitte", "doctrine", "domina", "junker-queen", "mauga", "mei", "mercy", "roadhog", "shion", "sierra", "soldier-76", "symmetra", "zenyatta"],
    "baptiste": ["ana", "bastion", "brigitte", "dmon", "echo", "illari", "jetpack-cat", "junker-queen", "junkrat", "juno", "lucio", "mei", "mercy", "orisa", "sierra", "soldier-76", "torbjorn", "tracer", "venture"],
    "bastion": ["hazard", "jetpack-cat", "lifeweaver", "mei", "mercy", "moira", "pharah", "shion", "symmetra", "vendetta", "wrecking-ball", "zarya"],
    "brigitte": ["anran", "doctrine", "doomfist", "hazard", "sierra", "sigma", "venture", "winston", "zarya"],
    "cassidy": ["baptiste", "brigitte", "doomfist", "genji", "junkrat", "juno", "lifeweaver", "mei", "moira", "reaper", "soldier-76", "symmetra", "venture", "winston", "wrecking-ball", "zenyatta"],
    "dmon": ["anran", "brigitte", "cassidy", "doctrine", "domina", "dva", "emre", "illari", "juno", "kiriko", "mercy", "moira", "shion", "sigma", "sojourn", "soldier-76", "wuyang", "zarya"],
    "doctrine": ["baptiste", "bastion", "echo", "jetpack-cat", "junkrat", "juno", "lifeweaver", "mei", "mercy", "orisa", "pharah", "reinhardt", "torbjorn", "zarya"],
    "domina": ["doctrine", "doomfist", "genji", "jetpack-cat", "mercy", "pharah", "roadhog", "sierra", "torbjorn", "wrecking-ball"],
    "doomfist": ["bastion", "dmon", "doctrine", "hanzo", "reinhardt", "soldier-76", "zenyatta"],
    "dva": ["ana", "ashe", "cassidy", "doctrine", "domina", "jetpack-cat", "mauga", "orisa", "reinhardt", "sigma", "sombra", "venture", "winston"],
    "echo": ["ana", "anran", "bastion", "hanzo", "hazard", "junker-queen", "mauga", "orisa", "pharah", "ramattra", "reinhardt", "roadhog", "sigma", "symmetra", "torbjorn", "tracer", "winston", "wrecking-ball", "wuyang", "zenyatta"],
    "emre": ["bastion", "echo", "junkrat", "mei", "roadhog", "sierra"],
    "freja": ["ana", "baptiste", "bastion", "doctrine", "hanzo", "hazard", "junker-queen", "junkrat", "lifeweaver", "mauga", "mei", "ramattra", "reaper", "reinhardt", "roadhog", "sojourn", "sombra", "symmetra", "torbjorn", "tracer", "venture", "wrecking-ball", "zenyatta"],
    "genji": ["baptiste", "junkrat", "kiriko", "lifeweaver", "mizuki", "sigma"],
    "hanzo": ["ana", "ashe", "baptiste", "doctrine", "illari", "kiriko", "mauga", "mei", "mizuki", "orisa", "ramattra", "roadhog", "sierra", "sojourn", "soldier-76", "symmetra", "torbjorn", "zenyatta"],
    "hazard": ["ashe", "dmon", "doctrine", "genji", "hanzo", "illari", "junker-queen", "juno", "kiriko", "lifeweaver", "shion", "sojourn", "soldier-76", "winston"],
    "illari": ["ashe", "bastion", "brigitte", "freja", "mauga", "mercy", "orisa", "ramattra", "reaper", "roadhog", "soldier-76", "torbjorn", "tracer", "venture", "wrecking-ball"],
    "jetpack-cat": ["anran", "brigitte", "doomfist", "junker-queen", "junkrat", "mei", "mizuki", "pharah", "reaper", "sigma", "symmetra", "vendetta", "venture", "wrecking-ball", "wuyang"],
    "junker-queen": ["cassidy", "domina", "doomfist", "dva", "hanzo", "roadhog", "sigma", "symmetra", "vendetta", "wrecking-ball"],
    "junkrat": ["ana", "bastion", "dmon", "doomfist", "junker-queen", "mei", "sierra", "symmetra", "torbjorn", "tracer", "vendetta", "zenyatta"],
    "juno": ["ana", "anran", "doomfist", "echo", "freja", "genji", "hanzo", "junker-queen", "junkrat", "mercy", "reaper", "reinhardt", "sierra", "venture", "wrecking-ball", "zenyatta"],
    "kiriko": ["ashe", "bastion", "mei", "orisa", "reaper", "roadhog", "sierra", "sombra", "widowmaker"],
    "lifeweaver": ["ana", "dmon", "reinhardt", "shion"],
    "lucio": ["ana", "ashe", "brigitte", "dmon", "domina", "doomfist", "echo", "freja", "genji", "hanzo", "hazard", "junker-queen", "junkrat", "juno", "mei", "ramattra", "reaper", "reinhardt", "sigma", "tracer", "vendetta", "venture", "widowmaker", "zenyatta"],
    "mauga": ["baptiste", "brigitte", "cassidy", "domina", "jetpack-cat", "junker-queen", "junkrat", "juno", "lifeweaver", "lucio", "mercy", "moira", "pharah", "reinhardt", "roadhog", "shion", "torbjorn", "vendetta", "venture", "zarya"],
    "mei": ["anran", "dmon", "domina", "doomfist", "hazard", "mauga", "orisa", "reaper", "reinhardt", "shion", "sierra", "tracer", "vendetta", "winston", "wrecking-ball", "zarya"],
    "mercy": ["anran", "doomfist", "genji", "hazard", "junker-queen", "junkrat", "mei", "pharah", "reaper", "reinhardt", "sigma", "wuyang", "zenyatta"],
    "mizuki": ["doomfist", "dva", "junker-queen", "junkrat", "mauga", "reinhardt", "sombra", "vendetta"],
    "moira": ["brigitte", "doctrine", "doomfist", "dva", "echo", "freja", "hazard", "junker-queen", "junkrat", "juno", "mercy", "reaper", "reinhardt", "shion", "vendetta", "venture", "winston", "wrecking-ball"],
    "orisa": ["anran", "brigitte", "cassidy", "dmon", "genji", "junkrat", "lifeweaver", "mauga", "reinhardt", "roadhog", "shion", "sierra", "sojourn", "torbjorn", "venture", "widowmaker", "winston", "wrecking-ball"],
    "pharah": ["anran", "genji", "hanzo", "hazard", "kiriko", "lifeweaver", "moira", "sigma", "tracer", "winston", "wrecking-ball", "zenyatta"],
    "ramattra": ["bastion", "cassidy", "doomfist", "dva", "hazard", "junker-queen", "juno", "lifeweaver", "mei", "roadhog", "torbjorn", "venture", "zarya"],
    "reaper": ["bastion", "dmon", "doctrine", "junkrat", "lifeweaver", "mauga", "ramattra", "sierra", "sigma", "soldier-76", "sombra", "wrecking-ball", "zarya", "zenyatta"],
    "reinhardt": ["ashe", "brigitte", "cassidy", "dmon", "domina", "genji", "hanzo", "hazard", "illari", "kiriko", "sigma", "soldier-76", "venture", "winston", "zarya"],
    "roadhog": ["anran", "brigitte", "cassidy", "dmon", "dva", "hazard", "junkrat", "reinhardt", "shion", "symmetra", "vendetta", "venture"],
    "shion": ["doctrine", "echo", "emre", "freja", "hanzo", "illari", "mercy", "pharah", "sierra", "sigma", "sojourn", "sombra", "zenyatta"],
    "sierra": ["ana", "bastion", "doctrine", "doomfist", "echo", "hazard", "junker-queen", "lifeweaver", "mauga", "mizuki", "pharah", "reinhardt", "roadhog", "sombra", "torbjorn", "vendetta", "wrecking-ball", "zenyatta"],
    "sigma": ["ana", "ashe", "cassidy", "doctrine", "emre", "illari", "junkrat", "mei", "orisa", "sierra", "sojourn", "soldier-76", "torbjorn", "wuyang", "zenyatta"],
    "sojourn": ["ana", "baptiste", "bastion", "brigitte", "doctrine", "domina", "illari", "jetpack-cat", "junkrat", "juno", "lifeweaver", "mei", "pharah", "reinhardt", "roadhog", "sombra", "symmetra", "torbjorn", "zenyatta"],
    "soldier-76": ["bastion", "doctrine", "junkrat", "lifeweaver", "mei", "mercy", "moira", "shion", "sierra", "torbjorn", "zenyatta"],
    "sombra": ["anran", "ashe", "brigitte", "cassidy", "dmon", "domina", "doomfist", "genji", "hazard", "illari", "jetpack-cat", "junkrat", "juno", "lifeweaver", "mei", "mercy", "pharah", "ramattra", "reinhardt", "roadhog", "symmetra"],
    "symmetra": ["anran", "brigitte", "dmon", "doomfist", "hazard", "lucio", "moira", "ramattra", "reaper", "reinhardt", "shion", "sierra", "vendetta", "venture", "winston"],
    "torbjorn": ["anran", "bastion", "brigitte", "doomfist", "genji", "hazard", "moira", "reaper", "shion", "vendetta", "venture", "wrecking-ball"],
    "tracer": ["domina", "doomfist", "hazard", "orisa", "reinhardt", "sojourn", "wrecking-ball", "zarya"],
    "vendetta": ["ashe", "dva", "hanzo", "kiriko", "mercy", "sigma", "sojourn", "soldier-76", "sombra", "widowmaker", "winston", "wrecking-ball", "zenyatta"],
    "venture": ["ana", "ashe", "bastion", "doctrine", "emre", "hanzo", "lifeweaver", "shion", "sigma", "sojourn", "soldier-76", "sombra", "wrecking-ball", "zenyatta"],
    "widowmaker": ["ana", "baptiste", "brigitte", "doctrine", "domina", "freja", "hanzo", "lifeweaver", "mauga", "mizuki", "reinhardt", "roadhog", "symmetra", "wuyang"],
    "winston": ["anran", "dmon", "freja", "shion", "zarya"],
    "wrecking-ball": ["anran", "baptiste", "doctrine", "doomfist", "emre", "junkrat", "kiriko", "soldier-76", "zenyatta"],
    "wuyang": ["ana", "bastion", "brigitte", "cassidy", "doctrine", "illari", "junker-queen", "kiriko", "lifeweaver", "mauga", "mei", "orisa", "ramattra", "reaper", "reinhardt", "sierra", "sombra", "torbjorn", "tracer", "zenyatta"],
    "zarya": ["ana", "domina", "doomfist", "echo", "freja", "hazard", "junker-queen", "junkrat", "juno", "moira", "pharah", "shion", "sierra", "sombra", "symmetra", "torbjorn", "venture", "wrecking-ball", "wuyang"],
    "zenyatta": ["bastion", "brigitte", "doctrine", "junker-queen", "torbjorn"],
  };
  const split = new Set([
    "ana|dmon",
    "ana|moira",
    "ana|reaper",
    "ana|vendetta",
    "anran|baptiste",
    "ashe|moira",
    "ashe|reaper",
    "baptiste|dva",
    "baptiste|winston",
    "bastion|orisa",
    "brigitte|reaper",
    "cassidy|freja",
    "dmon|zenyatta",
    "doomfist|lifeweaver",
    "doomfist|wuyang",
    "dva|torbjorn",
    "echo|illari",
    "emre|sombra",
    "freja|soldier-76",
    "genji|illari",
    "genji|wrecking-ball",
    "genji|wuyang",
    "hanzo|zarya",
    "junkrat|shion",
    "kiriko|tracer",
    "kiriko|venture",
    "lucio|winston",
    "mercy|tracer",
    "mercy|wrecking-ball",
    "moira|widowmaker",
    "reaper|widowmaker",
    "shion|tracer",
    "sojourn|zarya",
    "soldier-76|zarya",
    "sombra|torbjorn",
    "sombra|widowmaker",
    "sombra|zenyatta"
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
    return {ev,me,review,mechanic,experience:base,stat,score};
  }
  window.OW.review = {date,status,assess,pair};
})();
