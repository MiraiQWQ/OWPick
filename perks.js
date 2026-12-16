// 威能选择推荐规则（手写维护，可以随便改）
// 威能名字和说明由 update_data.py 从 OverFast API 抓进 data.json，这里只写「什么情况下选哪个」。
//
// 每个威能：英文名: [基础分, {条件: 权重}, "一句话说明它好在哪"]
//   基础分：没有任何条件时的倾向（同一级的两个威能比大小，差得不多就显示「均可」）
//   条件：
//     敌方特征   dive / flyer / poke / brawl / shield / proj / tank —— 按敌方有几个这类英雄累加
//     我方特征   ally_dive / ally_brawl / ally_poke / ally_flyer —— 按队友里有几个累加
//     地图模式   control / escort / hybrid / push / flashpoint / clash —— 选了这种模式的图就加
//     地图打法   map_poke / map_brawl / map_dive —— 这张图该打法偏强 +1，偏弱 −1
// 英文名必须和 OverFast 的英文威能名一致；对不上的威能只显示说明，不给推荐。

window.OWPICK_PERK_TRAITS = {
  dive:   { cn: "突进 / 切后排", heroes: ["winston", "dva", "doomfist", "wrecking-ball", "hazard", "genji", "tracer", "sombra", "venture", "anran", "vendetta", "shion", "echo"] },
  flyer:  { cn: "空中英雄", heroes: ["pharah", "echo", "mercy", "juno", "jetpack-cat", "freja"] },
  poke:   { cn: "远程消耗", heroes: ["widowmaker", "ashe", "hanzo", "cassidy", "sojourn", "sierra", "freja", "zenyatta", "ana", "bastion", "domina", "sigma", "soldier-76"] },
  brawl:  { cn: "近身缠斗", heroes: ["reinhardt", "junker-queen", "ramattra", "mauga", "roadhog", "zarya", "orisa", "dmon", "hazard", "reaper", "mei", "vendetta", "moira", "brigitte", "lucio", "doctrine"] },
  shield: { cn: "屏障", heroes: ["reinhardt", "sigma", "winston", "ramattra", "domina", "dmon"] },
  proj:   { cn: "投射物伤害", heroes: ["pharah", "junkrat", "hanzo", "echo", "genji", "zenyatta", "ramattra", "sigma", "mei", "torbjorn", "illari", "kiriko", "baptiste", "juno", "freja", "lifeweaver", "ana"] },
  tank:   { cn: "重装", role: "tank" },
};

window.OWPICK_PERKS = {
  // ---------- 重装 ----------
  "dmon": {
    "Beast Within": [0.5, { brawl: 0.3 }, "等离子剑命中给强力屏障回血，近身打架时屏障更耐用"],
    "MEKA Mobility": [0.4, { poke: 0.3, map_poke: 0.2 }, "举盾时助推器更省燃料，顶盾压上去更远"],
    "Overstrike": [0.6, { brawl: 0.3, dive: 0.2 }, "突进刺击大量吸血，冲进人堆也能活着出来"],
    "Focused Fusion": [0.4, { poke: 0.3, flyer: 0.4 }, "主武器改成精准慢射，能打到远处和空中的目标"],
  },
  "domina": {
    "Efficient Design": [0.6, { poke: 0.3, dive: 0.2 }, "放完屏障阵列回护盾并开始回血，抗消耗"],
    "Extended Power": [0.4, { poke: 0.2, map_poke: 0.3, flyer: 0.2 }, "光子马格南射程 +20%，远距离对枪更占便宜"],
    "Disruptive Detonation": [0.5, { dive: 0.4, brawl: 0.2 }, "爆能水晶爆炸减速，留住冲脸和切后排的人"],
    "Corporate Retreat": [0.5, { poke: 0.2, map_poke: 0.2 }, "屏障阵列能挪一次位置，拉扯阵线更灵活"],
  },
  "doomfist": {
    "One-Two": [0.5, {}, "火箭拳撞墙后装满子弹，连招伤害更高"],
    "Survival of the Fittest": [0.5, { brawl: 0.2, poke: 0.2 }, "击杀给过量生命值，上限更高，进场更能扛"],
    "Aftershock": [0.4, { dive: 0.2, ally_dive: 0.3 }, "裂地重拳减速 40%，队友更容易跟上集火"],
    "Power Matrix": [0.6, { proj: 0.25 }, "悍猛格挡开头能吸收飞弹，对面投射物多时充能更快"],
  },
  "dva": {
    "Bunny Power": [0.4, { dive: 0.2 }, "弹射时给过量生命值，呼叫机甲砸人范围更大"],
    "Extended Boosters": [0.6, { flyer: 0.3, poke: 0.2 }, "推进器撞人伤害更高、飞得更久，追人和骚扰后排"],
    "Shield System": [0.5, { proj: 0.25, poke: 0.1 }, "生命换成护盾，防护矩阵吸伤害还能回盾"],
    "Precision Fusion": [0.4, { flyer: 0.4, poke: 0.2, brawl: -0.2 }, "按 R 收拢散布，打远处和空中目标"],
  },
  "hazard": {
    "Reconstitution": [0.5, {}, "尖刺墙命中给尖刺护体多充能，能多挡一会"],
    "Anarchic Zeal": [0.5, { brawl: 0.3, dive: 0.2 }, "尖刺护体吸血，贴脸互殴时更耐打"],
    "Deep Leap": [0.4, { poke: 0.3, map_poke: 0.2 }, "狂跃距离更远，够得着站得远的后排，也方便撤退"],
    "Explosive Impalements": [0.6, { brawl: 0.2 }, "骨刺留下尖刺，用快速近身攻击 / 狂跃引爆，爆发更高"],
  },
  "junker-queen": {
    "Rampant Charge": [0.5, { poke: 0.2, shield: 0.1 }, "轰翻天时不可阻挡并减冷却，开团不怕被控"],
    "Battle Shout": [0.5, { ally_brawl: 0.2 }, "命令怒吼装满子弹，队友装弹也更快"],
    "Willy-Willy": [0.4, { poke: 0.2, shield: 0.1 }, "召回锯齿利刃时范围翻倍、伤害更高，拉人更容易"],
    "Savage Satiation": [0.6, { brawl: 0.3 }, "血斩 100% 吸血，近身打架续航强"],
  },
  "mauga": {
    "Kinetic Bandolier": [0.6, {}, "蛮力冲撞时装弹，火力更连贯"],
    "Pyromaniac": [0.4, { brawl: 0.3 }, "点燃敌人给过量生命值，正面硬刚更肉"],
    "Firewalker": [0.4, { brawl: 0.2, dive: 0.2 }, "蛮力冲撞点燃撞到的人，方便马上打出暴击"],
    "Combat Fuel": [0.6, { poke: 0.1 }, "暴击攒过量生命值，下次心脏过载更肉"],
  },
  "orisa": {
    "Defense Protocol": [0.5, { brawl: 0.2, poke: 0.2 }, "撼地猛刺蓄力时每秒回 100 血，放大更安全"],
    "Mobile Fortification": [0.5, { brawl: 0.3 }, "强固防御时不减速、不升温，近身更能打"],
    "Heavy Javelin": [0.4, { dive: 0.3 }, "能量标枪击退更远、撞墙伤害更高，专治冲脸的人"],
    "Protective Barrier": [0.6, { poke: 0.5, map_poke: 0.3, dive: -0.2 }, "标枪旋击改成放屏障，对付远程消耗"],
  },
  "ramattra": {
    "Relentless Form": [0.5, { brawl: 0.2 }, "天罚形态击杀能延长时间，打赢一波能接着打"],
    "Prolonged Barrier": [0.5, { poke: 0.4, map_poke: 0.3 }, "虚空屏障更大更久，对付远程消耗"],
    "Void Surge": [0.5, { poke: 0.2, flyer: 0.2 }, "虚空加速器持续射击时额外发射粒子，远处伤害更高"],
    "Nanite Repair": [0.5, { brawl: 0.3, dive: 0.2 }, "站在吞噬漩涡里每秒回 100 血，近身打架更耐"],
  },
  "reinhardt": {
    "Crusader's Fire": [0.5, { brawl: 0.2 }, "冲锋击晕敌人返还烈焰打击，火力更多"],
    "Crusader's Resolve": [0.5, { poke: 0.4 }, "举盾时更快开始回血，被消耗时更能扛"],
    "Shield Slam": [0.5, { dive: 0.3, brawl: 0.2 }, "举盾时能撞人击退，冲脸的人更难贴你"],
    "Ignited Fury": [0.5, { brawl: 0.3 }, "烈焰打击每打中一人加攻速，打人堆时锤得更快"],
  },
  "roadhog": {
    "Scrap Hook": [0.6, {}, "链钩命中就装 4 发，钩完马上能打一套"],
    "Here, Piggy Piggy": [0.4, { dive: 0.2 }, "鸡飞狗跳时链钩冷却大减，大招能钩好几个人"],
    "Hogdrogen Exposure": [0.5, { ally_brawl: 0.2, poke: 0.2 }, "呼吸器同时给附近队友回血"],
    "Toxic Exhaust": [0.5, { dive: 0.3, brawl: 0.3 }, "废品压缩器开着时前方敌人减速掉血，贴脸的人难受"],
  },
  "sigma": {
    "Kinetic Cycle": [0.5, { proj: 0.2 }, "动能俘获吸子弹还能减质量吸附冷却"],
    "Hyper Regeneration": [0.5, { poke: 0.3 }, "超能之球伤害能回实验屏障血量，屏障撑得更久"],
    "Hyper Strike": [0.4, { dive: 0.3 }, "超能之球命中 5 次后，快速近身攻击把人浮空击退，防贴脸"],
    "Levitation": [0.6, { map_poke: 0.2, poke: 0.1 }, "长按跳跃短暂上浮，抢高点、躲技能"],
  },
  "winston": {
    "Electric Charge": [0.5, {}, "电击的人越多跑得越快"],
    "Heavy Landing": [0.5, {}, "原始暴怒时喷射背包伤害和范围更大"],
    "Chain Lightning": [0.5, { poke: 0.2, flyer: 0.2 }, "蓄满的辅助攻击能弹射，远处和空中目标也能打"],
    "Revitalizing Barrier": [0.5, { ally_dive: 0.2, brawl: 0.2 }, "屏障发射器里的队友持续回血，跟你进场更好活"],
  },
  "wrecking-ball": {
    "Pack Rat": [0.6, {}, "急救包多回 100 血，进出更有底气"],
    "Multi-Ball": [0.4, {}, "地雷禁区后能再补 7 颗地雷，封路区域更大"],
    "Hang Time": [0.5, { flyer: 0.2 }, "重力坠击能在空中调整方向，伤害更高"],
    "Steamroller": [0.5, { tank: 0.2, brawl: 0.2 }, "动力铁球撞重装伤害翻倍，直接骚扰对面重装"],
  },
  "zarya": {
    "Jump-Ups": [0.5, { poke: 0.1 }, "辅助攻击后坐力更大，能跳上高台"],
    "Spotter": [0.5, { ally_dive: 0.2, ally_brawl: 0.2 }, "投射屏障还能让队友回血加速"],
    "Extra Oomph": [0.5, { poke: 0.2 }, "开屏障时粒子炮光束打伤害也能充能，没人打你也能攒能量"],
    "Energy Lance": [0.5, { brawl: 0.3, shield: 0.2 }, "粒子炮光束穿透，打扎堆的敌人更强"],
  },

  // ---------- 输出 ----------
  "anran": {
    "Smoulder": [0.5, { brawl: 0.2 }, "点燃多烧 1.5 秒，持续伤害更高"],
    "Heat Shield": [0.4, { dive: 0.2, brawl: 0.2 }, "开大时给过量生命值，点燃越多越肉"],
    "Short Fuse": [0.6, { poke: 0.3 }, "怒炎冲撞到人就减冷却，进出更频繁"],
    "Hungering Blaze": [0.4, { brawl: 0.3, dive: 0.2 }, "熠闪舞后续打击回血更多，正面缠斗更耐打"],
  },
  "ashe": {
    "Remote Detonator": [0.4, { shield: 0.3 }, "延时雷管能手动引爆，不用打中也能炸，绕过屏障"],
    "Double-Barreled": [0.5, { dive: 0.5 }, "被近身时短筒猎枪能连用两次，防切入"],
    "Viper's Sting": [0.6, { poke: 0.2, map_poke: 0.3, dive: -0.1 }, "连续两发开镜命中多 25 伤害，对枪更强"],
    "Airburst": [0.4, { brawl: 0.3, shield: 0.2 }, "延时雷管空中引爆范围更大还回子弹，炸扎堆的人"],
  },
  "bastion": {
    "Smart Bomb": [0.4, { flyer: 0.1 }, "A-36 战术榴弹跳得更高且不伤自己，方便抢高点"],
    "Configuration Reload": [0.6, { brawl: 0.2, shield: 0.2 }, "切换模式时榴弹冷却减少，伤害更连贯"],
    "Lindholm Explosives": [0.3, { shield: 0.5, brawl: 0.2, dive: -0.2, flyer: -0.2 }, "强攻模式改打爆炸火炮，溅射能绕过屏障"],
    "Self-Repair": [0.6, { dive: 0.3, poke: 0.2, flyer: 0.1 }, "按 E 快速回血，被集火或被切时多一条命"],
  },
  "cassidy": {
    "Bang Bang": [0.4, { dive: 0.4 }, "多一个闪光弹，被切时更好反打"],
    "Giddy Up": [0.5, { poke: 0.2 }, "翻滚后加速，转点和拉扯更灵活"],
    "Rollin' Round-Up": [0.4, { dive: 0.3, brawl: 0.2 }, "翻滚装弹时回血，近战缠斗更耐打"],
    "Silver Bullet": [0.6, { brawl: 0.2, tank: 0.2 }, "辅助攻击改成贯穿流血射击，打重装和扎堆目标"],
  },
  "echo": {
    "Aerial Munitions": [0.5, {}, "飞行时无限弹药"],
    "Partial Scan": [0.5, {}, "人格复制自带 30% 终极技能充能，复制后更快再开一次大"],
    "Full Salvo": [0.6, { brawl: 0.2, shield: 0.1 }, "黏性炸弹多发射 2 个，爆发更高"],
    "Focused Rush": [0.4, { dive: 0.2, poke: 0.2 }, "聚焦光线射程更远、移动更快，收残血更方便"],
  },
  "emre": {
    "Suppressive Security": [0.5, { dive: 0.4 }, "覆盖协议的子弹能减速，防突进"],
    "Enhanced Agility": [0.5, { poke: 0.2 }, "不开火时跑得更快，转点和拉扯灵活"],
    "Heat Sink": [0.6, { brawl: 0.2 }, "虹吸冲击枪直接命中返还热量，持续输出更久"],
    "Cyber Adhesion": [0.4, { dive: 0.3, flyer: 0.2 }, "赛博手雷能粘人并多 40 伤害，打机动目标更稳"],
  },
  "freja": {
    "Relentless Barrage": [0.6, {}, "瞄准射击直接命中返还弩箭弹药"],
    "Momentum Boost": [0.4, { dive: 0.3 }, "冲刺距离更远，躲切入"],
    "Aerial Recovery": [0.4, { poke: 0.3 }, "上升气流后在空中持续回血，抗消耗"],
    "Rising Winds": [0.6, { dive: 0.3, flyer: -0.1 }, "上升气流多一次（高度降低），机动性大增"],
  },
  "genji": {
    "Swift Cuts": [0.5, { poke: 0.2 }, "快速近身攻击减「影」的冷却，进出更频繁"],
    "Dragon's Thirst": [0.5, { brawl: 0.2 }, "「斩」的挥击吸血，斩进人堆也能活"],
    "Blade Twisting": [0.5, {}, "「影」对半血以下的敌人追加伤害，收割更稳"],
    "Meditation": [0.5, { proj: 0.15, brawl: 0.15 }, "开「闪」时每秒回 50 血，被集火时更能活"],
  },
  "hanzo": {
    "Sonic Disruption": [0.4, { dive: 0.2 }, "「音」让附近急救包失效，切后排的人没地方回血"],
    "Dragon Fury": [0.6, {}, "命中后射速提高，连射更快"],
    "Frost Arrow": [0.4, { dive: 0.4, brawl: 0.1 }, "霜冻之箭减速，留住突进英雄"],
    "Scatter Arrows": [0.6, { brawl: 0.3, shield: 0.1 }, "「岚」的箭分裂弹射，打扎堆和室内更强"],
  },
  "hudson": {
    "Storm Protection": [0.5, { poke: 0.2, dive: 0.2 }, "挡雨伞多撑 1 秒"],
    "Wiretap": [0.4, { dive: 0.3 }, "急救包多回血，还会暴露来吃急救包的敌人，防侧袭"],
    "Static Recharge": [0.5, { brawl: 0.2, dive: 0.2 }, "生命值换护盾，大摆拳打中回盾，近身更耐打"],
    "Knockout": [0.5, { dive: 0.2 }, "击杀重置大摆拳冷却，适合连续收割"],
  },
  "junkrat": {
    "Nitro Boost": [0.4, {}, "炸弹轮胎能加速冲刺，但伤害降低"],
    "Bomb Voyage": [0.6, {}, "震荡地雷起飞后射速提高，空中狂轰"],
    "Mine Recycling": [0.4, { dive: 0.2 }, "用震荡地雷击杀返还一次充能"],
    "Frag Cannon": [0.6, { flyer: 0.3, poke: 0.2 }, "榴弹飞得更快，更容易打中远处和空中目标"],
  },
  "mei": {
    "Skating Rink": [0.5, { ally_brawl: 0.3 }, "暴雪里的队友加速回血，大招配合冲锋"],
    "Glacial Propulsion": [0.5, { flyer: 0.2, map_poke: 0.2 }, "二段跳造冰柱把自己弹起来，上高台"],
    "Deep Freeze": [0.4, { dive: 0.4, brawl: 0.2 }, "主要攻击持续命中能冻住人，防贴脸"],
    "Cryo-Storm": [0.6, { dive: 0.3, brawl: 0.3 }, "急冻时周围敌人减速掉血，冲你的人得付出代价"],
  },
  "pharah": {
    "Concussive Force": [0.4, { brawl: 0.1 }, "震荡冲击带最多 30 爆炸伤害（6v6 是 15）"],
    "Helix Shields": [0.6, { poke: 0.2 }, "生命值换护盾，火箭直击触发回盾，空中更持久"],
    "Fuel Stores": [0.5, {}, "疾冲背包回燃料，过量燃料上限翻倍，滞空更久"],
    "Rocket Salvo": [0.5, { brawl: 0.2 }, "位移后下一发多两枚小火箭，爆发更高"],
  },
  "reaper": {
    "Soul Reaving": [0.6, {}, "捡灵魂之球回 50 血，打架续航"],
    "Lingering Wraith": [0.4, { poke: 0.2 }, "幽灵形态结束后加速，进出更安全"],
    "Shadow Blink": [0.4, { poke: 0.2 }, "暗影步更快但更近，绕后更频繁"],
    "Trigger Finger": [0.6, { brawl: 0.2 }, "用技能或装填就刷新恐怖扳机冷却，爆发更高"],
  },
  "shion": {
    "Survival Instinct": [0.5, { brawl: 0.2 }, "机动闪避的过量生命值多保留 1 秒"],
    "X Machina": [0.5, {}, "交叉枪决对半血以下的敌人多 20% 伤害，收割更稳"],
    "Refuel": [0.5, { poke: 0.2, brawl: 0.2 }, "开纵情狂飙时立刻回 50 血并持续回血"],
    "Faces of Death": [0.5, { poke: 0.2, flyer: 0.1 }, "同时拥有侦察、专业、神准三种被动"],
  },
  "sierra": {
    "Full Flight": [0.5, { map_poke: 0.2 }, "锚点无人机飞得更远、抓钩距离更长"],
    "Tight Grip": [0.5, { poke: 0.2, flyer: 0.2 }, "散布收得更快，远距离更准"],
    "Medi-Drone": [0.5, { dive: 0.3, poke: 0.2 }, "锚点无人机带医疗包，可以给自己回血"],
    "Locked In": [0.5, { brawl: 0.2 }, "发射追踪弹后攻速 +20%"],
  },
  "sojourn": {
    "Overcharged": [0.5, {}, "超频时能量上限更高，电磁炮更痛"],
    "Deceleration Field": [0.5, { dive: 0.3, brawl: 0.2 }, "干扰弹减速，留人防突进"],
    "Friction Generators": [0.6, {}, "机动滑铲产生能量，更快打出满能电磁炮"],
    "Dual Thrusters": [0.4, { dive: 0.3 }, "机动滑铲多一次但跳不高，躲切入更灵活"],
  },
  "soldier-76": {
    "Helix Propulsion": [0.5, { flyer: 0.3, poke: 0.2 }, "螺旋飞弹飞得更快，打远处和空中目标"],
    "Tactical Salvo": [0.5, {}, "开大时飞弹冷却大减"],
    "Full Stride": [0.4, {}, "疾跑越跑越快，转点和撤退"],
    "Stim Pack": [0.6, { dive: 0.3, poke: 0.1 }, "生物力场换成强化药剂：自己回血加攻速，但不奶队友"],
  },
  "symmetra": {
    "Sentry Capacity": [0.5, { dive: 0.3 }, "多一个哨戒炮，防绕后"],
    "Perfect Alignment": [0.5, { poke: 0.2, shield: 0.2 }, "主武器射程 +20%"],
    "Hovering Barrier": [0.5, { poke: 0.4, map_poke: 0.2 }, "传送面板能改放向前移动的屏障，挡远程推进"],
    "Shield Battery": [0.5, { brawl: 0.2 }, "传送面板附近持续回护盾"],
  },
  "torbjorn": {
    "Hammer Time": [0.4, {}, "拿锻造锤时跑得更快"],
    "Pre-Heated": [0.6, { brawl: 0.2 }, "熔火核心同时开启热力过载，大招时自己也更能打"],
    "Anchor Bolts": [0.5, { map_poke: 0.2, dive: 0.2, flyer: 0.2 }, "炮台扔得更远并能挂在墙上，不好拆"],
    "Overloaded Turret": [0.5, { brawl: 0.2 }, "热力过载时炮台也强化"],
  },
  "tracer": {
    "Temporal Regen": [0.5, { poke: 0.2 }, "被动回血更早触发，打一下撤一下回得快"],
    "Kinetic Reload": [0.5, { brawl: 0.1 }, "近身攻击命中装 12 发子弹"],
    "Blink Packs": [0.4, {}, "吃急救包回一次闪现"],
    "Quantum Entanglement": [0.6, { dive: 0.2 }, "闪回后给过量生命值和子弹，回来就能再打"],
  },
  "vendetta": {
    "Extra Edge": [0.5, { poke: 0.2 }, "锋锐剑气耗能更少，能多放"],
    "Raging Storm": [0.5, { brawl: 0.3 }, "旋风疾步后继续转 3 下，打扎堆的人"],
    "Siphoning Strike": [0.5, { brawl: 0.2, dive: 0.2 }, "竖直劈斩吸血，近身更耐打"],
    "Relentless": [0.5, { poke: 0.2 }, "越战越勇能多叠 3 层，攻速和移速更高"],
  },
  "venture": {
    "Deep Burrow": [0.5, { poke: 0.2 }, "钻地时钻头突刺距离更远，进出更安全"],
    "Excavation Exhilaration": [0.5, {}, "地壳震击时冷却转得更快"],
    "SMART Extender": [0.4, { poke: 0.3, flyer: 0.4 }, "按 E 让智能挖掘钻射程翻倍 4 秒，够得着远处和空中"],
    "Covered In Dirt": [0.6, { brawl: 0.2, dive: 0.2 }, "猛钻打中给护盾，贴脸更耐打"],
  },
  "widowmaker": {
    "Scoped Efficiency": [0.5, {}, "开镜射击更省子弹，不用频繁换弹"],
    "Sniper's Instinct": [0.5, { dive: 0.2 }, "用完抓钩开镜充能更快，换点后马上能开枪"],
    "Seeker Mine": [0.4, { dive: 0.5 }, "剧毒诡雷会主动射毒镖且不消失，防绕后"],
    "Widow's Bite": [0.6, { brawl: 0.1, tank: 0.1 }, "开镜能充到 125%，充满可以贯穿"],
  },

  // ---------- 支援 ----------
  "ana": {
    "Local Anesthetic": [0.4, { dive: 0.3 }, "麻醉镖附带减速和伤害，被切时更保命"],
    "Speed Serum": [0.5, { ally_dive: 0.3, ally_brawl: 0.2, push: 0.2 }, "纳米激素给你和队友都加速，配合开团"],
    "Biotic Bounce": [0.6, { brawl: 0.3, dive: 0.2, ally_brawl: 0.2 }, "生物手雷弹一下再炸一次，团战多奶多伤"],
    "Headhunter": [0.3, { poke: 0.3, flyer: 0.4, map_poke: 0.3, dive: -0.2 }, "生物步枪能暴击，打远处和空中目标"],
  },
  "baptiste": {
    "Expanded Field": [0.5, { brawl: 0.3, ally_brawl: 0.3 }, "维生力场范围更大，抱团时更容易罩住所有人"],
    "Assault Burst": [0.4, { dive: 0.3 }, "愈合冲击后射速提高，被切时更能还手"],
    "Automated Healing": [0.6, { brawl: 0.2, dive: 0.1 }, "放技能就让肩负炮台自动给队友补血，治疗更稳"],
    "Rocket Boots": [0.4, { dive: 0.3, map_poke: 0.2 }, "动力战靴跳起后能横向冲刺，抢高点和躲切入"],
  },
  "brigitte": {
    "Combat Medic": [0.6, { dive: 0.3, brawl: 0.2 }, "近身攻击减恢复包冷却，混战时奶更多"],
    "Morale Boost": [0.4, { poke: 0.3, map_poke: 0.2 }, "流星飞锤触发的鼓舞士气更久，够不着人时也能持续回血"],
    "Inspiring Strike": [0.5, { brawl: 0.2, ally_brawl: 0.3 }, "能量盾击加速并立刻触发鼓舞士气，跟着冲锋更好用"],
    "Whiplash": [0.5, { dive: 0.4 }, "流星飞锤能把人抽到墙上多打伤害，专治贴脸切入"],
  },
  "doctrine": {
    "Saving Grace": [0.5, { poke: 0.2, dive: 0.2 }, "焕生无人机挂上就立刻回 40 血，救急更快"],
    "Sanguine Siphon": [0.5, { dive: 0.3, brawl: 0.2 }, "灌注永生权杖造成伤害时回血，被切时更能活"],
    "Transfusion": [0.5, { brawl: 0.2 }, "打伤害减灌注冷却，敢输出时技能更多"],
    "Cost of Life": [0.5, { poke: 0.2, dive: -0.3 }, "少 25 血换 20% 治疗，没人切你时更划算"],
  },
  "illari": {
    "Rapid Construction": [0.5, { dive: 0.3, poke: 0.1 }, "治疗光塔放得更快、冷却更短，被拆了马上补"],
    "Summer Solstice": [0.4, {}, "桎梏灼日时飞得更快更久、射速更高"],
    "Solar Flare": [0.5, { brawl: 0.3, ally_brawl: 0.2 }, "治疗光束时能给前方队友一次群奶，抱团时奶量大"],
    "Sunburn": [0.5, { dive: 0.4 }, "烈日冲击点燃敌人，防身同时打伤害"],
  },
  "jetpack-cat": {
    "Ulterior Motive": [0.6, {}, "生物猫爪弹的治疗量回燃料，飞得更久"],
    "Transport Shielding": [0.4, { poke: 0.3, ally_dive: 0.2 }, "带着队友时多护盾，转运更安全"],
    "Purrfect Form": [0.5, { brawl: 0.2, ally_brawl: 0.2 }, "呼噜噜每次脉冲 3 波，团战效果更强"],
    "Claws Out": [0.4, { dive: 0.4 }, "快速近身攻击定期强化，减速贴身的敌人"],
  },
  "juno": {
    "Familiar Vitals": [0.5, {}, "脉冲星飞雷锁定队友更快，奶人更顺手"],
    "Locked On": [0.5, { brawl: 0.2, ally_brawl: 0.2 }, "飞雷每打中一个敌人减冷却，敌人扎堆时更频繁"],
    "Lift Off": [0.4, { dive: 0.3 }, "火星套靴能三段跳，躲切入"],
    "Faster Blaster": [0.6, {}, "滑翔推进时医疗冲击枪连射，奶量和伤害更稳"],
  },
  "kiriko": {
    "Urgent Care": [0.5, { dive: 0.3 }, "「符」追残血队友更快，救急"],
    "Fortune Teller": [0.5, { poke: 0.1 }, "「锥」命中顺带给前面的队友贴两张「符」"],
    "Ready Step": [0.5, { dive: 0.3 }, "「瞬」之后攻速、装填更快，反打切入"],
    "Foxtrot": [0.5, { ally_dive: 0.3, ally_brawl: 0.2, poke: 0.2 }, "「铃」给队友加速，配合开团或撤退"],
  },
  "lifeweaver": {
    "Petal Protection": [0.5, { poke: 0.2 }, "站在花瓣平台上的队友持续回血"],
    "Dashing Escape": [0.5, { dive: 0.4 }, "回春疾行距离更远，躲切入"],
    "Sow the Seed": [0.5, { ally_dive: 0.2 }, "能扔种子给队友过量生命值和加速"],
    "Superbloom": [0.5, { dive: 0.3 }, "棘刺扎够数量会爆炸，自保能力更强"],
  },
  "lucio": {
    "Soundwave Rider": [0.5, {}, "滑墙后音波击退更远、伤害更高，适合推人下悬崖"],
    "Beat Drop": [0.5, { brawl: 0.2, dive: 0.2 }, "开音障时自动开强音，团战续航强"],
    "Noise Violation": [0.4, { poke: 0.2, ally_poke: 0.2 }, "强音时切歌范围更大，照顾站得分散的队友"],
    "Accelerando": [0.6, { dive: 0.2, brawl: 0.1 }, "加速音乐开着时射速提高，打架更凶"],
  },
  "mercy": {
    "Angelic Resurrection": [0.5, { poke: 0.1 }, "重生后获得过量生命值，复活不容易被秒"],
    "Winged Reach": [0.5, { dive: 0.2, map_poke: 0.1 }, "守护天使距离更远，躲人更灵活"],
    "Chain Boost": [0.6, { ally_poke: 0.2 }, "天使之杖的辅助攻击同时连到第二个队友"],
    "Double Dose": [0.4, { dive: 0.3, brawl: 0.2 }, "快速治疗多一次但每次少一点，压力大时救急"],
  },
  "mizuki": {
    "Wellspring": [0.5, { brawl: 0.2 }, "安魂灵气攒得更快"],
    "Exposed Soul": [0.5, { dive: 0.3 }, "缚魂锁链命中后对目标增伤 30%，反打切入"],
    "Resonant Return": [0.6, { ally_brawl: 0.2 }, "疗魂斗笠多弹一次、每弹治疗更高"],
    "Quickstep": [0.4, { ally_dive: 0.3, poke: 0.2 }, "替魂纸人激活时安魂灵气里的队友加速"],
  },
  "moira": {
    "Destruction's Divide": [0.4, {}, "聚合射线能切成纯治疗或纯伤害，效果 +30%"],
    "Ethical Nourishment": [0.6, { dive: 0.2, brawl: 0.2 }, "生化之球的前 30 治疗瞬间生效，救急更快"],
    "Reversal": [0.4, { brawl: 0.2 }, "生化之球可以折返，多次扫过人群"],
    "Phantom Step": [0.6, { dive: 0.3, poke: 0.2 }, "消散更久并能跳更高，保命和上高台"],
  },
  "sombra": {
    "Life Hack": [0.5, { ally_dive: 0.2 }, "电磁脉冲同时给附近队友在线修复"],
    "CTRL ALT ESC": [0.5, { dive: 0.2 }, "残血时位移传动后马上开始回血"],
    "Data Packet": [0.5, {}, "用在线修复侵入急救包减冷却"],
    "Cybersecurity": [0.5, { brawl: 0.2, dive: 0.2 }, "赛博空间对残血队友治疗翻倍"],
  },
  "wuyang": {
    "Overflow": [0.5, {}, "飞流步时回弹药和治疗资源"],
    "Balance": [0.5, { brawl: 0.2 }, "水珠打出伤害后养神泉的被动治疗更强"],
    "Ebb and Flow": [0.5, { brawl: 0.2, ally_brawl: 0.2 }, "翻江浪会回流到出发点，多作用一次"],
    "Falling Rain": [0.5, { poke: 0.2, dive: 0.1 }, "同时控制 3 颗水珠，伤害和范围降低"],
  },
  "zenyatta": {
    "Discordant Repair": [0.4, { dive: 0.3 }, "打带「乱」的敌人时吸血，被切时能反打"],
    "Ascendance": [0.6, { map_poke: 0.2, poke: 0.1 }, "长按跳跃能悬浮，打高点、躲地面技能"],
    "Focused Destruction": [0.5, { dive: 0.3 }, "辅助攻击蓄力更快还能多存一颗「灭」，近身爆发更高"],
    "Dual Harmony": [0.5, { poke: 0.2, ally_dive: 0.2 }, "两颗「谐」但治疗打折，照顾分散的队友"],
  },
};
