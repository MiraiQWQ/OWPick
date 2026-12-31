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
  // 当前支援版黑影的普通在线修复无法沿用旧版对敌人直接侵入的结论。
  // 仅暂停依赖旧版技能的传统坦克对位，原始对局统计仍完整保留。
  const SOMBRA_REVIEW_TARGETS=new Set(['mauga','wrecking-ball','sigma','junker-queen','roadhog','hazard','doomfist']);
  function reworkReason(a,b){
    const D=window.OW.data,other=a==='sombra'?b:b==='sombra'?a:'';
    if(!SOMBRA_REVIEW_TARGETS.has(other)||D.H.sombra?.role!=='support')return '';
    if(!(D.heroInfo('sombra')?.ab||[]).some(x=>x[0]==='在线修复'&&/盟友/.test(x[1])&&/部署物/.test(x[1])))return '';
    if(!good.sombra?.includes(other)&&!single.sombra?.includes(other))return '';
    return '旧版黑影侵入敌人的经验待复核；当前普通能力针对盟友与部署物，电磁脉冲有单独技能窗口。';
  }
  function status(a,b){
    const D = window.OW.data;
    if(a===b || !D.H[a] || !D.H[b]) return 'unknown';
    const result = good[a]?.includes(b) ? 'good' : good[b]?.includes(a) ? 'bad' :
      single[a]?.includes(b) ? 'singleGood' : single[b]?.includes(a) ? 'singleBad' :
      split.has([a,b].sort().join('|')) ? 'split' : 'unknown';
    if(result==='unknown') return result;
    if(reworkReason(a,b))return 'stale';
    if([a,b].some(id=>D.modePatches(id).some(p=>p.k==='balance' && p.d>date))) return 'stale';
    return result;
  }
  // 仅存跨源核对后的分档，不复制原始评分。任一方仅给微弱优势时取保守档。
  const mild = new Set('ana|bastion ana|reinhardt anran|ana anran|emre anran|illari ashe|cassidy ashe|junkrat ashe|moira ashe|reaper ashe|soldier-76 ashe|symmetra ashe|torbjorn baptiste|pharah bastion|brigitte bastion|domina bastion|orisa brigitte|genji brigitte|reaper brigitte|wrecking-ball cassidy|anran cassidy|lucio cassidy|mercy cassidy|sierra cassidy|vendetta cassidy|zarya dmon|anran dmon|kiriko dmon|moira dmon|widowmaker doctrine|ramattra doctrine|roadhog domina|doomfist domina|genji doomfist|ashe dva|baptiste dva|echo dva|hazard dva|illari dva|juno dva|kiriko dva|lifeweaver dva|mercy dva|orisa dva|shion dva|soldier-76 dva|torbjorn dva|venture echo|dmon echo|doomfist echo|mizuki echo|ramattra echo|symmetra echo|vendetta emre|bastion emre|jetpack-cat emre|pharah freja|brigitte freja|pharah genji|baptiste genji|emre genji|freja genji|illari genji|kiriko genji|mizuki genji|sierra genji|sojourn genji|wuyang hanzo|bastion hanzo|cassidy hanzo|mizuki hanzo|sombra hanzo|zarya hazard|genji hazard|widowmaker illari|echo illari|pharah jetpack-cat|dmon jetpack-cat|reinhardt junker-queen|winston junkrat|shion junkrat|tracer junkrat|vendetta juno|jetpack-cat juno|mei kiriko|mei kiriko|roadhog lifeweaver|roadhog lifeweaver|zarya lucio|doctrine mauga|ramattra mei|dva mei|genji mei|junker-queen mei|shion mei|venture mizuki|junkrat mizuki|mauga moira|dva moira|sierra moira|sigma moira|sombra orisa|ramattra pharah|mizuki pharah|torbjorn ramattra|dva ramattra|winston reaper|anran reaper|orisa reinhardt|cassidy reinhardt|hazard reinhardt|venture roadhog|moira shion|widowmaker sierra|echo sierra|mauga sierra|pharah sigma|bastion sigma|junkrat sigma|mauga sojourn|cassidy sojourn|mauga soldier-76|lucio soldier-76|sierra soldier-76|zarya sombra|ana sombra|bastion sombra|doctrine sombra|emre sombra|junker-queen sombra|lifeweaver sombra|sigma sombra|widowmaker sombra|wrecking-ball sombra|zenyatta symmetra|wrecking-ball torbjorn|dmon torbjorn|lucio torbjorn|reinhardt tracer|ashe tracer|hanzo tracer|juno tracer|kiriko tracer|lifeweaver tracer|sigma tracer|sojourn tracer|sombra vendetta|doctrine vendetta|domina vendetta|emre vendetta|kiriko vendetta|lifeweaver venture|emre venture|widowmaker widowmaker|emre widowmaker|freja widowmaker|hanzo widowmaker|illari widowmaker|jetpack-cat widowmaker|junker-queen widowmaker|juno widowmaker|mei widowmaker|mizuki widowmaker|sierra widowmaker|sojourn winston|anran winston|lucio winston|soldier-76 winston|sombra wrecking-ball|anran wrecking-ball|ashe wrecking-ball|genji wrecking-ball|hanzo wrecking-ball|mercy wrecking-ball|sojourn wrecking-ball|wuyang wuyang|symmetra'.split(' '));
  const hard = new Set('ana|mauga bastion|winston cassidy|pharah dva|freja moira|genji orisa|doomfist pharah|brigitte pharah|reaper pharah|reinhardt pharah|vendetta soldier-76|pharah winston|ana winston|genji winston|widowmaker wrecking-ball|widowmaker zarya|dva zenyatta|orisa'.split(' '));
  const mapSupport = {
  "ilios": [
    "brigitte",
    "hazard",
    "jetpack-cat",
    "lucio",
    "pharah",
    "roadhog"
  ],
  "antarctic-peninsula": [
    "cassidy",
    "kiriko",
    "zarya"
  ],
  "nepal": [
    "hazard",
    "jetpack-cat",
    "symmetra"
  ],
  "lijiang-tower": [
    "jetpack-cat",
    "lucio",
    "pharah",
    "symmetra"
  ],
  "oasis": [
    "cassidy",
    "zarya"
  ],
  "samoa": [
    "junker-queen",
    "mauga"
  ],
  "busan": [
    "dmon",
    "mauga"
  ],
  "havana": [
    "ashe",
    "widowmaker",
    "zenyatta"
  ],
  "dorado": [
    "doomfist"
  ],
  "grimsvotn": [
    "ana",
    "hanzo",
    "junkrat"
  ],
  "junkertown": [
    "lifeweaver"
  ],
  "circuit-royal": [
    "ashe",
    "bastion",
    "domina",
    "sierra",
    "sigma",
    "zenyatta"
  ],
  "watchpoint-gibraltar": [
    "ashe",
    "winston"
  ],
  "rialto": [
    "domina",
    "mei"
  ],
  "numbani": [
    "juno"
  ],
  "kings-row": [
    "ana",
    "widowmaker",
    "wrecking-ball"
  ],
  "hollywood": [
    "genji"
  ],
  "paraiso": [
    "baptiste",
    "torbjorn"
  ],
  "eichenwalde": [
    "junkrat",
    "reinhardt",
    "torbjorn"
  ],
  "neon-junction": [
    "mizuki"
  ],
  "colosseo": [
    "anran",
    "doomfist",
    "lucio",
    "sombra",
    "tracer"
  ],
  "new-queen-street": [
    "shion",
    "soldier-76",
    "tracer"
  ],
  "runasapi": [
    "soldier-76"
  ],
  "new-junk-city": [
    "anran",
    "junker-queen"
  ],
  "aatlis": [
    "brigitte",
    "dmon",
    "junker-queen",
    "mauga",
    "shion",
    "vendetta"
  ]
};
  const mapConfirmed=(map,id)=>mapSupport[map]?.includes(id)===true &&
    !window.OW.data.modePatches(id).some(p=>p.k==='balance' && p.d>date);
  const neutralBelow=.5;
  // 仅对已逐项复核的战术条件注明类型，不能由职业或关键词推断。
  const tactics={
    'pharah|venture':['输出压制','留在探奇的有效射程外，注意低顶通道和落地补充燃料的时机。'],
    'sombra|baptiste':['机制克制','留技能处理维生力场，确认装置位置再出手。优势主要来自破坏保人手段。'],
    'vendetta|emre':['输出压制','需要先接近并挡住正面火力。对方拉开距离时优势很有限。'],
    'widowmaker|mei':['输出压制','依赖长枪线。美可以用冰墙封住视野，近距离不能照搬这个判断。'],
    'wrecking-ball|ashe':['环境干扰','可把艾什挤出高台并逼她交位移，队友能跟进才容易转化为击杀。']
  };
  function assess(a,b,ev=window.OW.data.counterEvidence(a,b),me=window.OW.data.mechanicalEvidence(a,b)){
    const state=status(a,b);
    if(state==='unknown'||state==='stale') return null;
    const rule=me && !me.stale ? me : null;
    const stats=!ev ? '暂无对位统计' : ev.kind==='mixed' ? '仅有团战关联' :
      Math.abs(ev.score)<neutralBelow ? '统计差异很小' : '统计偏向'+(ev.score>0?'本方':'对手');
    const hint=conditions.get([a,b].sort().join('|'))||'';
    const why=rule ? '机制'+(rule.direction>0?'偏向本方':rule.direction<0?'偏向对手':'互克/提示')+' · '+rule.reason : hint;
    if(state==='split') return {state,score:0,label:'两站分歧',reason:[stats,why].filter(Boolean).join('，')};
    const direction=state==='good'||state==='singleGood'?1:-1;
    const key=direction>0?a+'|'+b:b+'|'+a;
    const tier=mild.has(key)?1:hard.has(key)?3:2;
    const effect=tactics[key]?.[0] || (rule?.kind==='技能交互'?'机制克制':
      ['wrecking-ball|ashe','winston|ashe','winston|widowmaker'].includes(key)?'环境干扰':
      rule?.kind==='位置依赖'?'输出压制':'');
    const score=direction*[0,.9,2,2.75][tier];
    return {state,tier,score,effect,conflict:!!ev && ev.raw*direction<0,
      label:state.startsWith('single')?'单站参考':'两站一致',reason:tactics[key]?.[1]||why};
  }
  function pair(a,b){
    const D=window.OW.data, ev=D.counterEvidence(a,b), me=D.mechanicalEvidence(a,b);
    const review=assess(a,b,ev,me), rule=me?.score??0;
    const experienceBase=review?.score??0;
    const condition=D.mapCondition(a,b,experienceBase);
    const base=experienceBase*(condition?.factor??1);
    // 机制解释适用条件，不重复累加。同向强度与来源数量分开。
    const mechanic=base?0:rule;
    const primary=base+mechanic;
    const limit=primary ? .25 : ev?.duel!=null ? .8 : Infinity;
    const statBase=ev && (primary || Math.abs(ev.score)>=neutralBelow)
      ? Math.max(-limit,Math.min(limit,ev.score)) : 0;
    const statWeight=1, stat=statBase; // 旧版复核工具不再按段位修正。
    // 半分边界按绝对值取整，否则正反两侧可能相差 0.01。
    const value=primary+stat;
    const score=ev || primary ? (Math.sign(value)*Math.round(Math.abs(value)*100)/100 || 0) : null;
    const corroborated=(rule>0 && me?.corroborates!==false) || (ev?.kind==='duel' && ev.score>=.5);
    const clear=score>=1.5 && primary+statBase>=1.5 && review?.tier>=2 && rule>=0 &&
      (review.state==='good'||(review.state==='singleGood' && corroborated && !condition));
    const strength=review?.tier===3?'明显硬克':review?.tier===2?'较强克制':
      primary?'轻微优势':review?.state==='split'?'两站分歧':'无明确克制';
    return {ev,me,review,mechanic,experience:base,experienceBase,condition,staleReason:reworkReason(a,b),statBase,statWeight,stat,score,clear,strength};
  }
  window.OW.review = {date,status,assess,pair,mapConfirmed,reworkReason};
})();
