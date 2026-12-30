/* OWPick 3.0.0-alpha · 55 英雄能力卡（待逐张战术审核）。
 * 基础事实：2.1.0 data.json 的英雄职责和官方技能说明，另参考 OW Companion
 * 基本武器/治疗机制。分类是人工战术判断，非胜率、非实测数值，不复制原资料。
 * primary=主要可提供的能力；assist=条件性/辅助；缺项不等于绝对做不到。
 */
'use strict';
const split=s=>s?s.split(' '):[];
// 用户实战审核确认的具体能力，其它暂定字段仍不升级置信度。
const verifiedByUser={'doctrine':['burstHeal'],'jetpack-cat':['antiAir']};
// 稳定辅助覆盖另作资料标签；不能因为有辅助对空就自动视为可靠第二火力位。
const reliableAux={ana:['antiAir'],baptiste:['antiAir'],illari:['antiAir'],sojourn:['antiAir'],torbjorn:['antiAir'],'jetpack-cat':['antiAir']};
// 自体恢复依赖与一般治疗需求分开：敌方禁疗对前者的影响尤其直接。
const recoveryReliance={roadhog:'high',mauga:'high',reaper:'high','junker-queen':'secondary',moira:'secondary'};
// 事实型自保机制：屏障/格挡、充能泡、短时间护盾、炮台预警、抗控或脱离方式不同，不能自动补偿所有敌方压力。
const SELF_DEFENSE={dva:['intercept','escape'],zarya:['bubble'],orisa:['resistControl','intercept'],mauga:['resistControl'],ramattra:['barrier','stance'],reinhardt:['barrier'],sigma:['barrier','intercept'],winston:['barrier','escape'],doomfist:['escape'],hazard:['escape'], 'wrecking-ball':['escape'], 'junker-queen':['temporaryHealth'],roadhog:['selfHeal'],torbjorn:['temporaryHealth','turret'],tracer:['escape'],genji:['escape','intercept'],reaper:['briefInvuln','escape'],mei:['briefInvuln'],venture:['briefInvuln','escape'],anran:['briefInvuln','escape'],hudson:['stance','escape'],shion:['escape'],vendetta:['stance','escape'],echo:['escape'],pharah:['escape'],sojourn:['escape'],freja:['escape'],brigitte:['barrier'],moira:['briefInvuln','escape'],kiriko:['briefInvuln','escape'],lucio:['escape'], 'lifeweaver':['escape'],sombra:['escape'],wuyang:['escape'], 'jetpack-cat':['escape'],mizuki:['escape'],juno:['escape'],illari:['escape']};
// 基础攻击类型用于解释可拦截性，不等于英雄全部技能或实时伤害。
const shot=new Set(split('ana ashe baptiste bastion cassidy emre freja hanzo hudson illari junkrat juno kiriko lifeweaver lucio mercy mizuki orisa pharah reaper roadhog shion sierra sojourn soldier-76 sombra torbjorn tracer widowmaker wuyang zenyatta wrecking-ball sigma doomfist dva hazard junker-queen jetpack-cat doctrine'));
const nonshot=new Set(split('domina reinhardt winston zarya symmetra moira vendetta brigitte'));
const mixed=new Set(split('dmon echo genji mei ramattra venture anran'));
const attackType=id=>shot.has(id)?'shot':nonshot.has(id)?'nonshot':mixed.has(id)?'mixed':'unknown';
// 交战能力只描述单个英雄的机制和使用条件；没有英雄对英雄的特例。
// 主动接近、被动反击、持续覆盖、技能窗口分别建模。未审核字段不视作不存在。
const CONTACT_OVERRIDES=Object.freeze({
 dmon:{access:'team-push'},
 // 直接限制位移的短距手段，与单次命中/击退窗口区分。
 cassidy:{stop:'contact',stopEffect:'hinder',escape:'limited'},brigitte:{stop:'contact',stopEffect:'displace',escape:'limited'},
 mei:{stop:'sustained',stopEffect:'slow',escape:'limited'},sigma:{stop:'window',stopEffect:'hard-control',denial:'window',escape:'limited'},
 ana:{stop:'window',stopEffect:'hard-control',escape:'limited'},roadhog:{stop:'window',stopEffect:'displace',escape:'limited'},
 orisa:{stop:'window',stopEffect:'displace',denial:'window',escape:'limited'},reinhardt:{stop:'window',stopEffect:'hard-control',escape:'limited'},
 dva:{denial:'repeatable',escape:'active'},genji:{denial:'window',escape:'active'},
 zarya:{denial:'none',escape:'limited'},winston:{escape:'active'},tracer:{escape:'active'},
 widowmaker:{escape:'limited'},hanzo:{escape:'limited'},ashe:{escape:'limited'},
 // A support's ally-dependent movement does not imply autonomous offensive access.
 mercy:{escape:'ally-dependent'},lifeweaver:{escape:'limited'},kiriko:{escape:'ally-dependent'},
 lucio:{escape:'active',stop:'window'},moira:{escape:'active'},'jetpack-cat':{escape:'active'},
 'junker-queen':{stop:'window'},juno:{escape:'active'},baptiste:{escape:'limited'},
 illari:{stop:'window',stopEffect:'displace',escape:'active'},
 mizuki:{stop:'window',stopEffect:'hard-control',escape:'active'},
 hudson:{stop:'contact',stopEffect:'slow',escape:'active'},
 domina:{stop:'window',stopEffect:'displace',escape:'limited'},
 torbjorn:{stop:'window',stopEffect:'area-turret',escape:'limited'}
});
function engagement(id,role,range,styles,threats,primary,assist,status){
 const p=split(primary),a=split(assist),s=split(styles),t=split(threats),self=SELF_DEFENSE[id]||[];
 const vertical=p.includes('vertical'),engage=p.includes('engage'),mobility=p.includes('mobility')||self.includes('escape');
 const activeDive=role!=='support'&&s[0]==='dive'&&engage&&(vertical||mobility||self.includes('briefInvuln'));
 const air=t.includes('air');
 const access=air?'air-angle':activeDive?'active-dive':vertical&&role!=='support'?'highground':role==='support'&&(vertical||mobility)?'support-mobility':p.includes('approach')||engage?'team-push':'lane';
 const station=role==='tank'?(activeDive?'roaming-front':'front'):air?'air':role==='support'?'support':activeDive?'flank':s[0]==='rush'?'close-front':'lane';
 return Object.freeze({access,station,range,escape:mobility?'active':'limited',stop:'unknown',stopEffect:'unknown',
  denial:p.includes('intercept')?'window':a.includes('intercept')?'window':'none',
  hasPressure:role!=='support'&&(p.some(k=>['burst','pressure','longPressure','area','beamBypass','engage','barrierBreak'].includes(k))||t.some(k=>['dive','beam','rush','air'].includes(k))),
  confidence:status==='provisional'?'provisional':'draft',...CONTACT_OVERRIDES[id]});
}

// OWN DATABASE PROVENANCE: per-field evidence is not blanket verification of tactical judgments.
const OFFICIAL_ROSTER='https://overwatch.blizzard.com/en-us/heroes/';
const PATCH_SOURCE='https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/';
const OFFICIAL_PAGES=Object.freeze({
 "winston": "https://overwatch.blizzard.com/en-us/heroes/winston/",
 "zarya": "https://overwatch.blizzard.com/en-us/heroes/zarya/",
 "reinhardt": "https://overwatch.blizzard.com/en-us/heroes/Reinhardt/",
 "orisa": "https://overwatch.blizzard.com/en-us/heroes/orisa/",
 "hazard": "https://overwatch.blizzard.com/en-us/heroes/hazard/",
 "wrecking-ball": "https://overwatch.blizzard.com/en-us/heroes/wrecking-ball/",
 "doomfist": "https://overwatch.blizzard.com/en-us/heroes/doomfist/",
 "sigma": "https://overwatch.blizzard.com/en-us/heroes/sigma/",
 "ramattra": "https://overwatch.blizzard.com/en-us/heroes/ramattra/",
 "junker-queen": "https://overwatch.blizzard.com/en-us/heroes/junker-queen/",
 "roadhog": "https://overwatch.blizzard.com/en-gb/heroes/roadhog/",
 "mauga": "https://overwatch.blizzard.com/en-us/heroes/mauga/",
 "hanzo": "https://overwatch.blizzard.com/en-us/heroes/hanzo/",
 "bastion": "https://overwatch.blizzard.com/en-us/heroes/bastion/",
 "widowmaker": "https://overwatch.blizzard.com/en-us/Heroes/widowmaker/",
 "ashe": "https://overwatch.blizzard.com/en-us/heroes/ashe/",
 "echo": "https://overwatch.blizzard.com/en-us/heroes/echo/",
 "tracer": "https://overwatch.blizzard.com/en-us/heroes/tracer/",
 "pharah": "https://overwatch.blizzard.com/en-us/heroes/pharah/",
 "soldier-76": "https://overwatch.blizzard.com/en-us/heroes/soldier-76/",
 "torbjorn": "https://overwatch.blizzard.com/en-us/heroes/torbjorn/",
 "junkrat": "https://overwatch.blizzard.com/en-us/heroes/junkrat/",
 "mei": "https://overwatch.blizzard.com/en-us/heroes/mei/",
 "symmetra": "https://overwatch.blizzard.com/en-us/heroes/symmetra/",
 "freja": "https://overwatch.blizzard.com/en-us/heroes/freja/",
 "reaper": "https://overwatch.blizzard.com/en-us/heroes/reaper/",
 "venture": "https://overwatch.blizzard.com/en-us/heroes/venture/",
 "sojourn": "https://overwatch.blizzard.com/en-us/heroes/sojourn/",
 "emre": "https://overwatch.blizzard.com/en-us/heroes/emre/",
 "anran": "https://overwatch.blizzard.com/en-us/heroes/anran/",
 "genji": "https://overwatch.blizzard.com/en-us/heroes/genji/",
 "vendetta": "https://overwatch.blizzard.com/en-us/heroes/vendetta/",
 "illari": "https://overwatch.blizzard.com/en-us/heroes/illari/",
 "juno": "https://overwatch.blizzard.com/en-us/heroes/juno/",
 "brigitte": "https://overwatch.blizzard.com/en-us/heroes/brigitte/",
 "baptiste": "https://overwatch.blizzard.com/en-gb/heroes/baptiste/",
 "kiriko": "https://overwatch.blizzard.com/en-us/heroes/kiriko/",
 "lucio": "https://overwatch.blizzard.com/en-us/heroes/lucio/",
 "mercy": "https://overwatch.blizzard.com/en-us/heroes/mercy/",
 "lifeweaver": "https://overwatch.blizzard.com/en-us/heroes/lifeweaver/",
 "mizuki": "https://overwatch.blizzard.com/en-us/heroes/mizuki/",
 "wuyang": "https://overwatch.blizzard.com/en-us/heroes/wuyang/",
 "moira": "https://overwatch.blizzard.com/en-us/heroes/moira/",
 "zenyatta": "https://overwatch.blizzard.com/en-us/heroes/zenyatta/",
 "sierra": "https://overwatch.blizzard.com/en-us/heroes/sierra/",
 "dmon": "https://overwatch.blizzard.com/en-us/heroes/dmon/",
 "domina": "https://overwatch.blizzard.com/en-us/heroes/domina/",
 "doctrine": "https://overwatch.blizzard.com/en-us/heroes/doctrine/",
 "jetpack-cat": "https://overwatch.blizzard.com/en-us/heroes/jetpack-cat/",
 "hudson": "https://overwatch.blizzard.com/en-us/heroes/hudson/",
 "sombra": "https://overwatch.blizzard.com/en-us/heroes/sombra/",
 "shion": "https://overwatch.blizzard.com/en-us/heroes/shion/",
 "cassidy": "https://overwatch.blizzard.com/en-us/heroes/cassidy/",
 "dva": "https://overwatch.blizzard.com/en-us/heroes/dva/",
 "ana": "https://overwatch.blizzard.com/en-us/heroes/ana/"
});
const FIELD_EVIDENCE=Object.freeze({
 "sigma": [
  [
   "intercept",
   "动能吸收作用在正面飞射物；重力崩引是一次投射控制。",
   "mechanic"
  ],
  [
   "barrier",
   "可投放和收回的实体屏障。",
   "mechanic"
  ]
 ],
 "dva": [
  [
   "intercept",
   "矩阵拦截飞射物；推进器是独立位移机制。",
   "mechanic"
  ],
  [
   "engage",
   "推进器可主动接近或转移空间。",
   "mechanic"
  ]
 ],
 "genji": [
  [
   "engage",
   "突进位移可主动接近，反弹针对飞射物。",
   "mechanic"
  ]
 ],
 "cassidy": [
  [
   "peel",
   "闪光弹可减速并封锁面前敌人的位移手段。",
   "mechanic"
  ]
 ],
 "ana": [
  [
   "antiHeal",
   "生化手雷能阻止敌人恢复生命。",
   "mechanic"
  ],
  [
   "peel",
   "睡眠镖需要命中目标，非持续反突。",
   "mechanic"
  ]
 ],
 "dmon": [
  [
   "barrier",
   "正面能量屏障及展开时的前推攻击。",
   "mechanic"
  ],
  [
   "approach",
   "推进器用于位移，另有可切换远近攻击的武器。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/24295381/reign-of-talon-season-4-heroes-of-busan-brings-out-the-best/"
  ],
  [
   "vertical",
   "用户实战确认推进器仅能在地面移动，不能作为垂直上高台或主动追空中英雄的能力。",
   "user"
  ],
  [
   "vertical",
   "官方技能页明确限定推进器为水平移动。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/dmon/"
  ]
 ],
 "domina": [
  [
   "barrier",
   "硬光屏障可封锁区域。",
   "mechanic"
  ],
  [
   "range",
   "官方发布介绍定位远程 poke 坦克；实际有效射程待实测。",
   "description",
   "https://overwatch.blizzard.com/en-gb/news/24246206/"
  ],
  [
   "weaponRange",
   "Photon Magnum 的基础光束为中距离，末段有强力攻击。官方将整体定位为 poke 不意味着主武器有狙击射程。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/domina/"
  ]
 ],
 "doctrine": [
  [
   "burstHeal",
   "用户实战确认灌注左键以瞬间抬血、伤害为主，不是稳定范围治疗。",
   "user"
  ],
  [
   "range",
   "基础权杖用于中距离伤害/治疗，队友无人机提供治疗和攻速。",
   "mechanic"
  ],
  [
   "primaryWeapon",
   "社区整理将权杖标为即时命中，但该字段仍有未核对标记；保留候选记载，不升级为已核实类型。",
   "community-unconfirmed",
   "https://ow.januspy.com/en/hero/doctrine/"
  ],
  [
   "vertical",
   "官方确认普通 Shrouded Momentum 是水平冲刺，灌注后才可飞行。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/doctrine/"
  ]
 ],
 "jetpack-cat": [
  [
   "antiAir",
   "用户实战确认可辅助限制法老之鹰，半个空中输出。",
   "user"
  ],
  [
   "closeHeal",
   "多数辅助功能受与队友的距离限制。",
   "description",
   "https://overwatch.blizzard.com/en-us/news/24265934/weekly-recall-jetpack-cat-the-purr-fect-storm/"
  ],
  [
   "primaryWeapon",
   "9月官方补丁单独调整飞爪投射物的伤害和治疗。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/"
  ]
 ],
 "sombra": [
  [
   "remoteHeal",
   "用户实战确认当前支援版 Shift 和右键治疗距离不算远。",
   "user"
  ],
  [
   "role",
   "官方已将其列为支援，可使队友恢复、干扰敌方和部署物。",
   "mechanic"
  ],
  [
   "weaken",
   "2026年10月重做移除了常规针对英雄的 Hack；新减益降低对手自身的伤害和治疗输出，不能理解为常规禁疗或沉默。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/10/"
  ]
 ],
 "hudson": [
  [
   "cover",
   "伞抵挡伤害并击退，抓钩连接地形进行接近；烟雾限制视野。",
   "mechanic"
  ],
  [
   "styles",
   "官方发布介绍强调高机动与近身交战；伞和烟幕也能为队友提供条件性保护。",
   "description",
   "https://overwatch.blizzard.com/en-us/news/24316571/crack-the-case-in-overwatch-season-6-chasing-shadows/"
  ],
  [
   "primaryWeapon",
   "社区高级信息面板整理显示四发同步手枪为即时命中，有距离衰减；官方说明确认四连发，不等于长枪线英雄。",
   "community",
   "https://ow.januspy.com/en/hero/hudson/"
  ],
  [
   "control",
   "近身冲撞带减速；伞阻挡伤害并击退；抓钩连接地形。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/hudson/"
  ]
 ],
 "shion": [
  [
   "engage",
   "官方描述多段冲刺与近身持续压迫。",
   "description",
   "https://overwatch.blizzard.com/en-us/news/24271881/ride-in-with-claws-out-for-reign-of-talon-season-3-into-the-tigers-den/"
  ],
  [
   "engage",
   "基础技能为 Kira Pistols、Execution、Joyride、Evade 与终极技能；主动位移和主要火力单独处理。",
   "ability-list",
   "https://overwatch.blizzard.com/en-us/heroes/shion/"
  ],
  [
   "primaryWeapon",
   "社区高级信息整理及官方发布的玩法介绍一致指向即时命中双枪；有效射程和对空仍另评。",
   "community",
   "https://ow.januspy.com/en/hero/shion/"
  ]
 ],
 "anran": [
  [
   "engage",
   "有向前冲刺的攻击，也有短时躲伤并回复自身的近身攻击。",
   "mechanic"
  ],
  [
   "primaryWeapon",
   "朱雀扇主攻击发射火焰投射物，具有飞行时间。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/anran/"
  ],
  [
   "control",
   "11月正式服移除 Inferno Rush 击退，不能据此当可靠打断。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/"
  ]
 ],
 "emre": [
  [
   "attackType",
   "基础枪械为三连发。有效射程与稳定对空仍待核对。",
   "description"
  ],
  [
   "primaryWeapon",
   "开镜收紧散布并延长有效距离；社区资料将三连发武器归类为即时命中，需保留来源层级。",
   "community",
   "https://ow.januspy.com/en/hero/emre/"
  ]
 ],
 "zarya": [
  [
   "beamBypass",
   "主要攻击是短程光束。",
   "mechanic"
  ]
 ],
 "reinhardt": [
  [
   "barrier",
   "正面屏障与冲锋是不同功能。",
   "mechanic"
  ]
 ],
 "wrecking-ball": [
  [
   "mobility",
   "球形态提供移动速度能力。",
   "mechanic"
  ]
 ],
 "junker-queen": [
  [
   "speed",
   "怒吼为自身及队友提供临时生命和移动速度。",
   "mechanic"
  ]
 ],
 "mauga": [
  [
   "sustain",
   "心脏超载提供减伤并让附近友军靠伤害自疗。",
   "mechanic"
  ]
 ],
 "ramattra": [
  [
   "area",
   "漩涡在地面位置制造减速及向下牵引。",
   "mechanic"
  ]
 ],
 "mei": [
  [
   "area",
   "主射短距离持续减速，不只依赖单次控制。",
   "mechanic"
  ],
  [
   "primaryWeapon",
   "官方基础技能说明近程喷雾可减速；避免把限时创意活动改动误写成常规技能。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/mei/"
  ]
 ],
 "symmetra": [
  [
   "beamBypass",
   "主射为近程、可提高伤害的光束。",
   "mechanic"
  ]
 ],
 "widowmaker": [
  [
   "range",
   "瞄准模式为远程狙击；抓钩可转移至高处。",
   "mechanic"
  ]
 ],
 "ashe": [
  [
   "range",
   "开镜提高精度和单次伤害，降低射击节奏。",
   "mechanic"
  ]
 ],
 "venture": [
  [
   "engage",
   "地上或地下冲刺可击退，钻地下时能躲避伤害。",
   "mechanic"
  ]
 ],
 "reaper": [
  [
   "selfSave",
   "幽灵形态暂时免疫伤害，期间不能主动射击。",
   "mechanic"
  ]
 ],
 "junkrat": [
  [
   "attackType",
   "基础攻击是可反弹的爆炸投射物。",
   "mechanic"
  ]
 ],
 "illari": [
  [
   "closeHeal",
   "副射使用中距离消耗资源的治疗光束。",
   "mechanic"
  ]
 ],
 "juno": [
  [
   "speed",
   "加速环提升经过其中队友的移动速度。",
   "mechanic"
  ],
  [
   "primaryWeapon",
   "开发者说明主武器设计为类似即时命中的武器；锁定鱼雷是另一个主动投射技能。",
   "description",
   "https://overwatch.blizzard.com/en-us/news/24107757/"
  ]
 ],
 "kiriko": [
  [
   "remoteHeal",
   "治疗符可跟随指定队友。",
   "mechanic"
  ]
 ],
 "mercy": [
  [
   "boost",
   "可提升当前连接队友的伤害。",
   "mechanic"
  ]
 ],
 "moira": [
  [
   "closeHeal",
   "主射面向前方可同时治疗多名队友。",
   "mechanic"
  ]
 ],
 "zenyatta": [
  [
   "antiSustain",
   "易伤珠提高指定敌方承受的伤害。",
   "mechanic"
  ]
 ],
 "doomfist": [
  [
   "engage",
   "火箭重拳蓄力后向前冲并击退；还有跃击与格挡。",
   "mechanic"
  ]
 ],
 "hazard": [
  [
   "engage",
   "基础技能包含跃击与尖刺防护、墙体，分别是接近和区域干扰手段。",
   "ability-list"
  ]
 ],
 "orisa": [
  [
   "intercept",
   "旋转标枪消除飞射物、阻挡近战、推动敌人并加快前进；投掷标枪另有控制。",
   "mechanic"
  ],
  [
   "primaryWeapon",
   "基础聚变驱动器为等离子投射物，现行技能页仍为热量制武器。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/patch-notes/beta/2022/04/"
  ]
 ],
 "roadhog": [
  [
   "intercept",
   "重做后的垃圾压缩器能吸收飞射物并形成爆炸物；钩子和呼吸回血仍是独立技能。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/heroes/roadhog/"
  ]
 ],
 "winston": [
  [
   "beamBypass",
   "主要武器是正面锥形电击；跳包与投射屏障是不同的主动技能。",
   "mechanic"
  ]
 ],
 "bastion": [
  [
   "pressure",
   "突击形态是移动速度较低但火力强的旋转枪，另有爆炸弹。",
   "mechanic"
  ]
 ],
 "echo": [
  [
   "vertical",
   "基础技能包含飞行、滑翔与延时爆炸的黏弹；聚焦光束为单独技能。",
   "mechanic"
  ]
 ],
 "freja": [
  [
   "vertical",
   "基础技能包含 Quick Dash 和 Updraft，与瞄准射击是分开的。",
   "ability-list"
  ]
 ],
 "hanzo": [
  [
   "vertical",
   "能够攀爬墙体，弓箭、跃步和音波箭是不同功能。",
   "mechanic"
  ]
 ],
 "pharah": [
  [
   "vertical",
   "火箭发射器、喷射位移、升空喷射和悬停分属基础功能。",
   "ability-list"
  ]
 ],
 "sierra": [
  [
   "antiAir",
   "标记后步枪射弹可追踪目标；命中标记是追踪生效的前提，实际空战稳定性待核对。",
   "mechanic"
  ],
  [
   "antiAirReliability",
   "用户实战确认延迟弹道导致对空不稳定；只列条件性辅助对空，不计可靠主要或可靠辅助覆盖。",
   "user"
  ],
  [
   "projectileTravel",
   "官方九月补丁确认远距离弹道时间影响武器可靠性，随后提高弹速；仍不等于稳定对空。",
   "description",
   "https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/"
  ]
 ],
 "sojourn": [
  [
   "attackType",
   "主射是快速飞行的投射物，命中产生能量；另有滑铲和区域伤害。",
   "mechanic",
   "https://overwatch.blizzard.com/en-gb/heroes/sojourn/"
  ]
 ],
 "soldier-76": [
  [
   "mobility",
   "基础技能包含疾跑和生物力场，还有脉冲步枪与螺旋飞弹。",
   "ability-list"
  ]
 ],
 "torbjorn": [
  [
   "area",
   "基础技能包含部署炮台和过载；官方页面没有确认每种空战环境的稳定覆盖。",
   "ability-list"
  ]
 ],
 "tracer": [
  [
   "mobility",
   "基础技能包含闪现和时间回溯；没有因此自动赋予垂直接近标签。",
   "ability-list"
  ]
 ],
 "vendetta": [
  [
   "engage",
   "剑姿抵御正面部分伤害，旋斩向前冲刺；有单独的近战大招。",
   "mechanic"
  ]
 ],
 "baptiste": [
  [
   "burstSave",
   "维生装置和再生爆发是独立技能；主射为三连发。",
   "ability-list",
   "https://overwatch.blizzard.com/en-us/heroes/baptiste/"
  ]
 ],
 "brigitte": [
  [
   "peel",
   "基础技能包含护盾、盾击、飞锤，以及恢复包和鼓舞。可靠性取决于接触距离。",
   "ability-list"
  ]
 ],
 "lifeweaver": [
  [
   "burstSave",
   "生命之握拉回队友并在移动途中保护；平台和位移技能分开。",
   "mechanic",
   "https://overwatch.blizzard.com/en-gb/heroes/lifeweaver/"
  ]
 ],
 "lucio": [
  [
   "speed",
   "歌曲可切换近距离团队治疗或加速；声波为短距离击退。",
   "mechanic"
  ]
 ],
 "mizuki": [
  [
   "peel",
   "基础技能包含束缚链、归返与结界，持续治疗和限制技能要分别评估。",
   "ability-list"
  ],
  [
   "primaryWeapon",
   "可反弹的飞刃是常规攻击，结界吸收飞射物为终极技能。",
   "mechanic",
   "https://overwatch.blizzard.com/en-us/news/24246206/overwatch-spotlight-the-reign-of-talon-begins/"
  ]
 ],
 "wuyang": [
  [
   "mainHeal",
   "可对选定目标进行主动资源治疗；治疗速率与资源消耗有关。",
   "mechanic"
  ]
 ]
});

// Weapon delivery is separate from the hero's complete kit. A cooldown or ultimate never changes the normal weapon classification.
// Values are OWPick classifications; unsupported precise falloff / velocity / cooldown numbers remain null.
const WEAPON_CLASSES=Object.freeze({
 hitscan:split('ashe bastion baptiste cassidy doctrine emre hudson shion dva illari junker-queen mauga juno reaper roadhog soldier-76 sombra tracer wrecking-ball widowmaker'),
 projectile:split('anran doomfist echo freja genji hanzo hazard junkrat orisa kiriko lifeweaver lucio mercy mizuki jetpack-cat pharah sigma sierra torbjorn venture wuyang zenyatta'),
 beam:split('domina moira symmetra winston zarya'),
 melee:split('brigitte reinhardt vendetta'),
 dual:split('ana dmon mei ramattra sojourn'),
 unknown:split('')
});
// Role and normal-weapon geometry drive actual attack availability, not just whether a hero owns a projectile skill.
// 'mode' means a real alternate base weapon, 'window' is a temporary separate ability, not normal output.
const WEAPON_WINDOWS=Object.freeze({
 genji:{secondary:'melee',activation:'ultimate'},echo:{secondary:'beam',activation:'cooldown'},
 doomfist:{secondary:'melee',activation:'cooldown'},anran:{secondary:'melee',activation:'cooldown'},
 dmon:{primary:'melee',secondary:'hitscan',activation:'cooldown'},ramattra:{primary:'projectile',secondary:'melee',activation:'mode'},
 mei:{primary:'beam',secondary:'projectile',activation:'alternate-fire'},sojourn:{primary:'projectile',secondary:'hitscan',activation:'charge'},
 ana:{primary:'projectile',secondary:'hitscan',activation:'scope'},symmetra:{secondary:'projectile',activation:'alternate-fire'},
 winston:{secondary:'projectile',activation:'charge'},vendetta:{secondary:'projectile',activation:'conditional'},
 torbjorn:{secondary:'turret',activation:'deployable'},wuyang:{secondary:'heal',activation:'resource'},
 doctrine:{secondary:'heal',activation:'alternate-target'},sombra:{secondary:'weaken',activation:'cooldown'},
 roadhog:{secondary:'intercept',activation:'cooldown'}
});
// Patch observations are facts at the stated version and mode, not a claim that all values remain current.
// Only explicit mode scopes use 5v5/6v6 keys; pre-split or ambiguous observations remain historical.
const PARAMETER_OBSERVATIONS=Object.freeze({
 sierra:[
  ['Helix Rifle','projectileSpeed',120,'m/s','2026-09-08','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/'],
  ['Helix Rifle','damage',8.5,'hp','2026-09-08','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/'],
  ['Tremor Charge','cooldown',7,'s','2026-09-08','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/'],
  ['Helix Rifle','damage',7.5,'hp','2026-12-08','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Helix Rifle','damage',8,'hp','2026-12-18','6v6','https://overwatch.blizzard.com/en-gb/news/patch-notes/pc%20%20/']],
 doctrine:[
  ['Infuse','cooldown',9,'s','2026-11-03','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/'],
  ['Shrouded Momentum','cooldown',10,'s','2026-11-03','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/'],
  ['Eternal Scepter','infusedHealing',110,'hp','2026-11-03','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/'],
  ['Eternal Scepter','infusedDamage',80,'hp','2026-11-03','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/'],
  ['Shrouded Momentum','cooldown',8,'s','2026-12-08','5v5','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Shrouded Momentum','cooldown',8,'s','2026-12-08','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Eternal Scepter','damage',60,'hp','2026-12-08','5v5','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Eternal Scepter','healing',50,'hp','2026-12-08','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Eternal Scepter','infusedHealing',100,'hp','2026-12-08','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/'],
  ['Eternal Scepter','infusedDamage',75,'hp','2026-12-08','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/12/']],
 sombra:[['Cyberspace','weakenPercent',40,'%','2026-11-03','5v5','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/11/'],['Hotfix','duration',10,'s','2026-12-18','6v6','https://overwatch.blizzard.com/en-gb/news/patch-notes/pc%20%20/']],
 dmon:[['Hero','baseHealth',250,'hp','2026-12-23','6v6','https://overwatch.blizzard.com/en-us/news/patch-notes/','2026-12-08']],
 orisa:[['Javelin Spin','initialKnockback',12,'game-unit','2026-12-23','5v5','https://overwatch.blizzard.com/en-us/news/patch-notes/','2026-12-08']],
 dva:[['Fusion Cannons','pelletDamage',1.8,'hp','2026-12-18','6v6','https://overwatch.blizzard.com/en-gb/news/patch-notes/pc%20%20/'],['Mech','totalHealth',575,'hp','2026-12-18','6v6','https://overwatch.blizzard.com/en-gb/news/patch-notes/pc%20%20/']],
 domina:[['Hero','totalHealth',450,'hp','2026-12-18','6v6','https://overwatch.blizzard.com/en-gb/news/patch-notes/pc%20%20/']],
 symmetra:[['Teleporter','placementRange',25,'m','2026-09-08','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/'],['Teleporter','reuseCooldown',1.25,'s','2026-09-08','pre-split','https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/09/']]
});
function parameterObservations(id){
 return Object.freeze((PARAMETER_OBSERVATIONS[id]||[]).map(([ability,field,value,unit,patch,mode,source,effectivePatch])=>Object.freeze({ability,field,value,unit,patch,effectivePatch:effectivePatch||patch,mode,source,status:'historical-observation'})));
}
const HEAL_GEOMETRY=Object.freeze({
 ana:{type:'targeted-shot',reach:'long',limits:['视线','命中']},baptiste:{type:'area-projectile',reach:'mid',limits:['弹道','队友聚集程度']},
 brigitte:{type:'contact-aura-and-pack',reach:'close',limits:['近战光环距离','恢复包次数有限']},
 doctrine:{type:'targeted-weapon-and-drone',reach:'mid',limits:['灌注窗口','无人机']},
 illari:{type:'beam-and-deployable',reach:'mid',limits:['资源','治疗塔存活']},
 'jetpack-cat':{type:'radius-and-tether',reach:'close',limits:['队友距离','飞行状态']},
 juno:{type:'targeted-fire-and-homing',reach:'mid',limits:['视野','技能窗口']},
 kiriko:{type:'tracking-target',reach:'mid-long',limits:['视线或路径','飞行时间']},
 lifeweaver:{type:'targeted-charge',reach:'mid-long',limits:['蓄力','距离']},
 lucio:{type:'aura',reach:'close',limits:['队友距离','治疗与加速切换']},
 mercy:{type:'single-tether',reach:'mid',limits:['连接距离','治疗与增伤切换']},
 mizuki:{type:'aura-and-bounce',reach:'close',limits:['10米光环距离','治疗伞位置']},
 moira:{type:'close-spray-and-orb',reach:'close',limits:['资源','弹道与站位']},
 sombra:{type:'local-target-and-zone',reach:'close-mid',limits:['治疗距离','技能资源']},
 wuyang:{type:'targeted-resource',reach:'mid',limits:['资源','目标选择']},
 zenyatta:{type:'single-orb',reach:'mid-long',limits:['单目标覆盖','维持视线条件']}
});
function weaponProfile(id,range){
 const kind=Object.keys(WEAPON_CLASSES).find(k=>WEAPON_CLASSES[k].includes(id))||'unknown';
 const detail=WEAPON_WINDOWS[id]||{};
 const primary=detail.primary||kind,secondary=detail.secondary||null;
 const core=['doomfist','dmon','ramattra','mei','vendetta','anran'].includes(id)?'mixed-contact':primary;
 const interceptable=['hitscan','projectile'].includes(primary)?'yes':['beam','melee'].includes(primary)?'no':'unknown';
 const secondaryInterceptable=['hitscan','projectile'].includes(secondary)?'yes':['beam','melee'].includes(secondary)?'no':null;
 return Object.freeze({primary,secondary,activation:detail.activation||null,core,range,interceptable,secondaryInterceptable,
  precision:{falloffStart:null,falloffEnd:null,projectileSpeed:null},source:OFFICIAL_PAGES[id]||OFFICIAL_ROSTER,
  reportedPrimary:id==='doctrine'?'hitscan':null,sourceConfidence:['emre','hudson','shion'].includes(id)?'community-corroborated':id==='doctrine'?'unconfirmed':id==='anran'?'official-description':'draft-classification',status:'draft-classification',note:'攻击形态依据能力说明进行人工分类；无可靠数据的精确参数不填值。'});
}
function healingProfile(id){
 const profile=HEAL_GEOMETRY[id];return profile?Object.freeze({...profile,limits:Object.freeze(profile.limits),source:OFFICIAL_PAGES[id],status:'draft-classification'}):null;
}

function provenance(id){
 return Object.freeze({roster:OFFICIAL_ROSTER,officialPage:OFFICIAL_PAGES[id]||null,patchReference:PATCH_SOURCE,auditDate:'2026-12-30',
  fieldEvidence:Object.freeze((FIELD_EVIDENCE[id]||[]).map(([field,claim,type,url])=>Object.freeze({field,claim,type,source:type==='user'?'user-confirmed':url||OFFICIAL_PAGES[id],checked:'2026-12-30'}))),
  status:FIELD_EVIDENCE[id]?'partial-field-audit':'source-located',inference:'战术分类为 OWPick 自有推导，未宣称暴雪给出了克制结论。'});
}

const make=(id,cn,role,range,styles,threats,primary,assist,needs,note,status='draft')=>Object.freeze({
 id,cn,role,range,provenance:provenance(id),parameters:parameterObservations(id),weapon:weaponProfile(id,range),healing:healingProfile(id),engagement:engagement(id,role,range,styles,threats,primary,assist,status),attackType:attackType(id),selfDefense:Object.freeze(SELF_DEFENSE[id]||[]),recoveryReliance:recoveryReliance[id]||'none',styles:Object.freeze(split(styles)),threats:Object.freeze(split(threats)),
 primary:Object.freeze(split(primary)),assist:Object.freeze(split(assist)),needs:Object.freeze(split(needs)),
 note,status,verified:Object.freeze(verifiedByUser[id]||[]),reliableAux:Object.freeze(reliableAux[id]||[]),reviewed:'2026-12-30'
});
const rows=[
 // 坦克
 ['dmon','D.Mon','tank','mixed','rush','rush barrier burst','front barrier peel','approach burst','closeSupport','正面屏障、推进器、剑及切换远近武器；用户确认推进器只能地面移动，不提供垂直接近。','provisional'],
 ['domina','金驭','tank','mid','poke rush','barrier beam poke','front barrier beamBypass peel','burst area','closeSupport','硬光分段屏障与中距离光束可绕矩阵，声波推人撞墙带控；不计可靠远距对空。'],
 ['doomfist','末日铁拳','tank','close','dive','dive burst','engage vertical disrupt','front peel approach','remoteSupport','突进及击退为主，格挡主要保自身；退出路线和冷却决定成败。'],
 ['dva','D.Va','tank','close','dive','dive intercept burst','engage vertical intercept peel','front antiAir approach burst','remoteSupport interceptReliance','矩阵挡飞射物，不挡光束；能短时垂直追击，不算稳定远距对空。'],
 ['hazard','骇灾','tank','close-mid','dive rush','dive control area','engage vertical disrupt area','front peel barrier approach','remoteSupport','跳跃、尖刺墙和击退可切入；墙/格挡并非持续远程掩护。'],
 ['junker-queen','渣客女王','tank','close','rush','rush sustain antiheal','front pressure speed','engage peel disrupt antiHeal sustain','closeSupport','怒吼支持抱团推进，创伤自愈；禁疗主要依赖大招，不能当常驻；缺乏主动位移接近长枪线。'],
 ['mauga','毛加','tank','mid','rush poke','rush sustain','front sustain pressure','engage peel antiAir','closeSupport','冲撞、减伤和伤害自愈支持近中距正面；当前武器描述不完整，对空仅暂列辅助。','provisional'],
 ['orisa','奥丽莎','tank','mid','rush','rush intercept control','front intercept disrupt peel','pressure approach antiAir','closeSupport','强固与标枪适合正面抗控制；缺乏垂直追击，拦截不等于保护所有队友。'],
 ['ramattra','拉玛刹','tank','mixed','poke rush','barrier rush','front barrier barrierBypass pressure','area antiAir approach','closeSupport','远程形态消耗与近身穿盾拳（可越过实体屏障与部分射弹拦截）；漩涡只限制地面区域内目标，非稳定对空。'],
 ['reinhardt','莱因哈特','tank','close','rush','rush barrier','front barrier approach pressure','peel disrupt engage','closeSupport','稳定正面盾、近身推进；远处和高空目标难以稳定处理，需队友协同。'],
 ['roadhog','路霸','tank','close','rush','sustain burst control intercept','front disrupt sustain burst','peel intercept pressure','closeSupport','钩子创造机会，自疗和射弹压缩属条件性防护；不提供稳定团队屏障。'],
 ['sigma','西格玛','tank','mid','poke','poke barrier intercept','front barrier intercept cover','peel disrupt pressure','remoteSupport','中距离守枪线，屏障/吸收能保护火力位；光束与多角度贴身需谨慎。'],
 ['winston','温斯顿','tank','close','dive','dive barrier beam','engage vertical barrier approach beamBypass','front peel antiAir','remoteSupport','跳跃与罩子形成切入机会；蓄力是辅助远程，对空不是主任务。'],
 ['wrecking-ball','破坏球','tank','close-mid','dive','dive burst control','engage vertical disrupt','front peel mobility burst','remoteSupport','抓钩和撞击创造空间；团队护盾有条件，不能取代持续正面掩护。'],
 ['zarya','查莉娅','tank','close','rush','beam bubble','front beamBypass peel','pressure approach','closeSupport','充能护盾保护与蓄能（打泡送能量，非实体屏障），近距离光束克制拦截；依赖能量与有效距离。'],
 // 输出
 ['anran','安燃','damage','close','dive rush','dive rush burst','engage disrupt','area selfSave pressure','remoteSupport','主射是火焰投射物；短时无敌切入。十一月取消冲刺击退，不把冲刺当可靠打断。','provisional'],
 ['ashe','艾什','damage','long','poke','poke burst','antiAir longPressure','peel area burst vertical','peel remoteSupport','开镜枪线与对空可靠；短筒偏自保，遇贴身多角度切入需保护。'],
 ['bastion','堡垒','damage','mid','poke rush','poke burst','barrierBreak pressure','antiAir burst longPressure','peel closeSupport','高火力模式适合正面压制，机动受限；不能只靠一个爆发窗口。'],
 ['cassidy','卡西迪','damage','mid','poke rush','poke burst control','antiAir peel burst','pressure longPressure disrupt','peel','中距离直射和位移限制能反突；远距离衰减与高台机动是限制。'],
 ['echo','回声','damage','mid','dive poke','air dive burst beam','engage vertical burst','beamBypass pressure antiAir','remoteSupport cover','飞行、炸弹与低血量光束收割；空战有条件，不算稳定对空。'],
 ['emre','埃姆雷','damage','mid-long','poke','poke burst','antiAir longPressure pressure','burst selfSave','peel','三连发即时命中步枪与开镜延长射程，具备可靠对空与枪线能力；手雷与虹吸手枪提供条件续航。'],
 ['freja','弗蕾娅','damage','mid-long','poke dive','poke burst','longPressure vertical burst','engage pressure area','remoteSupport','高速爆炸弩箭、疾冲和上升角度；并非持续飞行，远程压制依赖弹道命中。'],
 ['genji','源氏','damage','close-mid','dive','dive burst intercept','engage vertical burst','intercept approach peel selfSave','remoteSupport interceptReliance','位移与反弹帮助切入，只挡可反弹飞射物；光束、控制和离场路线是限制。'],
 ['hanzo','半藏','damage','long','poke','poke burst','longPressure burst','vertical barrierBreak area antiAir','peel','远距离箭矢、视野和高台有价值；弹道不等同稳定直射对空。'],
 ['hudson','哈德逊','damage','close-mid','dive rush','dive control','engage disrupt','peel cover mobility burst vertical','remoteSupport','近中距四连发手枪、无敌伞格挡击退与冲撞减速，抓钩可抢高台但依赖地形。'],
 ['junkrat','狂鼠','damage','close-mid','rush poke','area burst control','area barrierBreak burst','peel disrupt vertical','closeSupport','爆炸物与陷阱压制狭窄区域和推进；对空和远距离直射不足。'],
 ['mei','美','damage','close-mid','rush','rush control area beam','peel area disrupt beamBypass','barrier cover longPressure selfSave','closeSupport','近程冰霜光束可绕过射弹拦截并持续减速，冰墙分割与自保；墙也可能阻断己方枪线或治疗。'],
 ['pharah','法老之鹰','damage','mid-long','poke dive','air poke area','vertical area longPressure','peel burst','remoteSupport cover','持续空中角度和火箭压地；对可靠直射敏感，非稳定对空手。'],
 ['reaper','死神','damage','close','rush dive','rush burst sustain','pressure burst selfSave','engage peel','closeSupport approach','贴身爆发自愈、幽灵撤退；射程短，需可靠接近路线。'],
 ['shion','死怨','damage','close-mid','dive rush','dive burst','engage burst','selfSave pressure mobility','remoteSupport','双枪连发、多向闪避与处刑/摩托突进，偏向近中距机动切入与收割。'],
 ['sierra','西拉','damage','mid','poke dive','poke area','pressure vertical','antiAir longPressure engage','peel','用户确认追踪射弹存在弹道延迟，对空不稳定；仅列条件性辅助对空，不能作为主要对空。','provisional'],
 ['sojourn','索杰恩','damage','mid-long','poke','poke burst','longPressure burst vertical','antiAir area mobility','peel','滑铲抢高台与蓄能强力射击；主射和蓄能限制对空稳定性。'],
 ['soldier-76','士兵：76','damage','mid-long','poke','poke','antiAir longPressure pressure','mobility closeHeal burst selfSave','peel','持续直射、疾跑与局部治疗；不是主治疗，缺乏有效硬控。'],
 ['symmetra','秩序之光','damage','close','rush','beam area','beamBypass area','barrierBreak approach cover mobility','closeSupport approach','近距离光束、炮台和传送；需要接近或预先布置，远距持续对空有限。'],
 ['torbjorn','托比昂','damage','mid-long','poke rush','area poke','area pressure','peel antiAir longPressure selfSave','peel','炮台可持续补充区域火力，作用依赖射线与能否被清除；弹道枪非稳定对空。'],
 ['tracer','猎空','damage','close','dive','dive burst','engage mobility selfSave','disrupt burst','remoteSupport','闪现闪回与侧翼牵制；贴身短射程，无法长期代替对空或队友保护。'],
 ['vendetta','斩仇','damage','close','dive rush','dive burst','engage vertical pressure','burst approach selfSave','remoteSupport approach','硬光大剑近战与掷剑位移，剑姿可正面减伤并弹近战；远程能量斩依赖格挡能量，非持续光束。'],
 ['venture','探奇','damage','close','dive rush','dive burst area','engage burst area','selfSave disrupt approach','remoteSupport approach','钻地和突刺可安全接近及撤出；短射程和高空目标是限制。'],
 ['widowmaker','黑百合','damage','long','poke','poke burst','antiAir longPressure burst','vertical area','peel remoteSupport','远程狙击主导长枪线；过近或多角度突进会降低输出空间。'],
 // 支援
 ['ana','安娜','support','long','poke dive','antiheal control','remoteHeal mainHeal antiHeal','antiAir peel burstSave closeHeal','peel','远距单体主治疗；睡眠反突有条件，对空需在治疗任务允许时进行。'],
 ['baptiste','巴蒂斯特','support','mid-long','poke rush','poke','mainHeal closeHeal burstSave','antiAir remoteHeal cover vertical pressure','peel','范围治疗与维生装置；分散高空队友覆盖较难，救援装置有冷却可被打掉。'],
 ['brigitte','布丽吉塔','support','close','rush dive','control','peel closeHeal','remoteHeal front cover burstSave','closeSupport','击退和屏障保护，恢复包补远处队友；光环依赖命中及距离，不是远距主治疗。'],
 ['doctrine','血律','support','mid','poke dive','burst','burstHeal mobility','remoteHeal pressure vertical','peel','用户复核：灌注左键以瞬间抬血与输出为主，不计稳定范围治疗；中距治疗覆盖仍待核对；普通冲刺水平，只有灌注后才能飞行。','provisional'],
 ['illari','伊拉锐','support','mid-long','poke','poke burst','longPressure closeHeal','antiAir peel remoteHeal mainHeal','peel','充能远距火力与中距治疗光束/光塔；塔可被清除，覆盖依赖站位。'],
 ['jetpack-cat','飞天猫','support','mid','dive','airMobility airAssist control','vertical mobility','antiAir remoteHeal closeHeal peel burstSave','cover remoteSupport','用户复核：可视为半个空中输出，能有效限制法老之鹰，计可靠辅助对空；其余治疗覆盖仍待确认。','provisional'],
 ['juno','朱诺','support','mid','rush dive','poke','mainHeal remoteHeal speed','closeHeal vertical mobility burstSave','peel','远近中距治疗与环域加速；治疗/输出受视野和技能节奏限制。'],
 ['kiriko','雾子','support','mid-long','dive poke','poke','remoteHeal mainHeal cleanse burstSave','peel mobility vertical burst','peel','纸符治疗、铃净化短时保护；铃与瞬移有冷却，苦无不是持续对空。'],
 ['lifeweaver','生命之梭','support','mid-long','poke dive','', 'remoteHeal burstSave','peel vertical mobility mainHeal','peel','单体治疗、拉回保护与平台；大范围持续治疗主要受大招及位置影响。'],
 ['lucio','卢西奥','support','close','rush dive','control','speed peel closeHeal','mobility burstSave','closeSupport','范围治疗、加速与击退；距离限制覆盖分散高台和双飞，不能独自替代主治疗。'],
 ['mercy','天使','support','mid','poke dive','airMobility','remoteHeal boost','mobility burstSave','peel cover','单体随队治疗与增伤不能常态并行，复活有风险；并非直接空中输出压力。'],
 ['mizuki','瑞稀','support','mid','rush poke','control','closeHeal peel','intercept burstSave','peel','10米近距光环与治疗伞，锁链反突、归返瞬移自保；大招结界才挡飞射物，难覆盖分散远程队友。'],
 ['moira','莫伊拉','support','close-mid','rush','beam','mainHeal closeHeal selfSave beamBypass','area mobility pressure','closeSupport','近距多人治疗、自保与光束绕拦截（对依赖反弹的脆皮切入有牵制）；远距持续治疗、净化和硬控不足。'],
 ['sombra','黑影','support','close-mid','dive rush','weaken','mobility disrupt weaken','closeHeal selfSave','remoteSupport','用户复核：Shift 和右键治疗距离不算远；官方10月重做常规敌方技能封锁改为弱化伤害/治疗输出，不能当禁疗或沉默；支援职责。','provisional'],
 ['wuyang','无漾','support','mid','poke rush','control','remoteHeal mainHeal','closeHeal peel burstSave mobility','peel','单体水泉资源治疗与增疗击退，保护水球依赖冷却；分散多人覆盖需核对。','provisional'],
 ['zenyatta','禅雅塔','support','long','poke','poke burst','longPressure boost','remoteHeal antiSustain peel burstSave','peel','易伤促进集火，单体持续治疗和大招救援；常规多人治疗少、缺逃生。']
];
const cards=Object.freeze(Object.fromEntries(rows.map(r=>[r[0],make(...r)])));
const labels=Object.freeze({
 front:'稳定前线',barrier:'屏障掩护',intercept:'拦截飞射物',cover:'枪线掩护',engage:'可靠切入',vertical:'垂直接近',
 approach:'安全接近',disrupt:'打乱阵型',peel:'后排保护',antiAir:'可靠对空',longPressure:'远程压制',
 weaken:'弱化敌方伤害及治疗输出',pressure:'正面压力',barrierBreak:'破盾火力',barrierBypass:'越过屏障',beamBypass:'绕过射弹拦截',
 area:'区域封锁',burst:'爆发集火',antiHeal:'限制治疗',antiSustain:'削弱续航',cleanse:'净化',
 remoteHeal:'远程治疗覆盖',closeHeal:'局部范围治疗',mainHeal:'持续主治疗',burstSave:'应急保护',burstHeal:'瞬间抬血',
 speed:'团队加速',sustain:'自体续航',mobility:'机动转点',boost:'输出增益',selfSave:'自身撤离/自保'
});
const threatLabels=Object.freeze({air:'空中输出',airMobility:'空中机动（非直接输出）',airAssist:'辅助空中压力',dive:'突进',poke:'远程枪线',rush:'抱团推进',barrier:'屏障',bubble:'充能护盾（打泡送能量）',intercept:'射弹拦截',beam:'光束',sustain:'高续航',antiheal:'禁疗',burst:'爆发',control:'控制',weaken:'弱化输出',area:'区域封锁'});
if(typeof module!=='undefined')module.exports={cards,labels,threatLabels};
if(typeof window!=='undefined')window.OWPickCapabilityCards={cards,labels,threatLabels};
