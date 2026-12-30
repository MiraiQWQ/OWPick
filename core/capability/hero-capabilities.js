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
const reliableAux={ana:['antiAir'],baptiste:['antiAir'],illari:['antiAir'],sojourn:['antiAir']};
// 自体恢复依赖与一般治疗需求分开：敌方禁疗对前者的影响尤其直接。
const recoveryReliance={roadhog:'high',mauga:'high',reaper:'high','junker-queen':'secondary',moira:'secondary'};
// 事实型自保机制：屏障/格挡、短时间护盾、抗控或脱离方式不同，不能自动补偿所有敌方压力。
const SELF_DEFENSE={dva:['intercept','escape'],zarya:['bubble'],orisa:['resistControl'],mauga:['resistControl'],ramattra:['barrier','stance'],reinhardt:['barrier'],sigma:['barrier','intercept'],winston:['barrier','escape'],doomfist:['escape'],hazard:['escape'], 'wrecking-ball':['escape'], 'junker-queen':['temporaryHealth'],roadhog:['selfHeal'],tracer:['escape'],genji:['escape','intercept'],reaper:['briefInvuln','escape'],mei:['briefInvuln'],venture:['briefInvuln','escape'],anran:['briefInvuln','escape'],echo:['escape'],pharah:['escape'],sojourn:['escape'],freja:['escape'],moira:['briefInvuln','escape'],kiriko:['briefInvuln','escape'],lucio:['escape'], 'lifeweaver':['escape'],sombra:['escape'],wuyang:['escape'], 'jetpack-cat':['escape']};
// 基础攻击类型用于解释可拦截性，不等于英雄全部技能或实时伤害。
const shot=new Set(split('ana ashe baptiste bastion cassidy emre freja hanzo hudson illari junkrat juno kiriko lifeweaver lucio mercy mizuki orisa pharah reaper roadhog shion sierra sojourn soldier-76 sombra torbjorn tracer widowmaker wuyang zenyatta wrecking-ball sigma doomfist dva hazard junker-queen jetpack-cat doctrine'));
const nonshot=new Set(split('domina reinhardt winston zarya symmetra moira vendetta brigitte'));
const mixed=new Set(split('dmon echo genji mei ramattra venture anran'));
const attackType=id=>shot.has(id)?'shot':nonshot.has(id)?'nonshot':mixed.has(id)?'mixed':'unknown';
const make=(id,cn,role,range,styles,threats,primary,assist,needs,note,status='draft')=>Object.freeze({
 id,cn,role,range,attackType:attackType(id),selfDefense:Object.freeze(SELF_DEFENSE[id]||[]),recoveryReliance:recoveryReliance[id]||'none',styles:Object.freeze(split(styles)),threats:Object.freeze(split(threats)),
 primary:Object.freeze(split(primary)),assist:Object.freeze(split(assist)),needs:Object.freeze(split(needs)),
 note,status,verified:Object.freeze(verifiedByUser[id]||[]),reliableAux:Object.freeze(reliableAux[id]||[]),reviewed:'2026-12-30'
});
const rows=[
 // 坦克
 ['dmon','D.Mon','tank','close-mid','rush','rush barrier burst','front barrier peel','approach burst','closeSupport','屏障、水平助推、剑和机枪可推进；垂直接近及持续对空仍待复核。','provisional'],
 ['domina','金驭','tank','mid','poke rush','barrier beam poke','front barrier beamBypass peel','burst area','closeSupport','分段屏障与击退守线；中距离光束不等于可靠远程对空。','provisional'],
 ['doomfist','末日铁拳','tank','close','dive','dive burst','engage vertical disrupt','front peel approach','remoteSupport','突进及击退为主，格挡主要保自身；退出路线和冷却决定成败。'],
 ['dva','D.Va','tank','close','dive','dive intercept burst','engage vertical intercept peel','front antiAir approach burst','remoteSupport interceptReliance','矩阵挡飞射物，不挡光束；能短时垂直追击，不算稳定远距对空。'],
 ['hazard','骇灾','tank','close-mid','dive rush','dive control area','engage vertical disrupt area','front peel barrier approach','remoteSupport','跳跃、尖刺墙和击退可切入；墙/格挡并非持续远程掩护。'],
 ['junker-queen','渣客女王','tank','close','rush','rush sustain antiheal','front engage pressure speed','peel disrupt antiHeal sustain','closeSupport','怒吼支持抱团推进，创伤自愈；禁疗主要依赖大招，不能当常驻。'],
 ['mauga','毛加','tank','mid','rush poke','rush sustain','front sustain pressure','engage peel antiAir','closeSupport','冲撞、减伤和伤害自愈支持近中距正面；当前武器描述不完整，对空仅暂列辅助。','provisional'],
 ['orisa','奥丽莎','tank','mid','rush','rush intercept control','front intercept disrupt peel','pressure approach antiAir','closeSupport','强固与标枪适合正面抗控制；缺乏垂直追击，拦截不等于保护所有队友。'],
 ['ramattra','拉玛刹','tank','mixed','poke rush','barrier rush','front barrier pressure','barrierBypass area antiAir approach','closeSupport','远程形态消耗与近身穿盾拳；漩涡只限制地面区域内目标，非稳定对空。'],
 ['reinhardt','莱因哈特','tank','close','rush','rush barrier','front barrier approach pressure','peel disrupt engage','closeSupport','稳定正面盾、近身推进；远处和高空目标难以稳定处理，需队友协同。'],
 ['roadhog','路霸','tank','close','rush','sustain burst control intercept','front disrupt sustain burst','peel intercept pressure','closeSupport','钩子创造机会，自疗和射弹压缩属条件性防护；不提供稳定团队屏障。'],
 ['sigma','西格玛','tank','mid','poke','poke barrier intercept','front barrier intercept cover','peel disrupt pressure','remoteSupport','中距离守枪线，屏障/吸收能保护火力位；光束与多角度贴身需谨慎。'],
 ['winston','温斯顿','tank','close','dive','dive barrier beam','engage vertical barrier approach','front peel antiAir beamBypass','remoteSupport','跳跃与罩子形成切入机会；蓄力是辅助远程，对空不是主任务。'],
 ['wrecking-ball','破坏球','tank','close-mid','dive','dive burst control','engage vertical disrupt','front peel mobility burst','remoteSupport','抓钩和撞击创造空间；团队护盾有条件，不能取代持续正面掩护。'],
 ['zarya','查莉娅','tank','close','rush','beam sustain barrier','front beamBypass peel','pressure barrier approach','closeSupport','双屏障保护与蓄能，近距离光束克制拦截；依赖能量与有效距离。'],
 // 输出
 ['anran','安燃','damage','close','dive rush','dive rush burst','engage disrupt','area selfSave pressure','remoteSupport','火焰与短时无敌切入；缺少远程枪线，稳定作用距离需复核。','provisional'],
 ['ashe','艾什','damage','long','poke','poke burst','antiAir longPressure','peel area burst vertical','peel remoteSupport','开镜枪线与对空可靠；短筒偏自保，遇贴身多角度切入需保护。'],
 ['bastion','堡垒','damage','mid','poke rush','poke burst','barrierBreak pressure','antiAir burst longPressure','peel closeSupport','高火力模式适合正面压制，机动受限；不能只靠一个爆发窗口。'],
 ['cassidy','卡西迪','damage','mid','poke rush','poke burst control','antiAir peel burst','pressure longPressure disrupt','peel','中距离直射和位移限制能反突；远距离衰减与高台机动是限制。'],
 ['echo','回声','damage','mid','dive poke','air dive burst beam','engage vertical burst','beamBypass pressure antiAir','remoteSupport cover','飞行、炸弹与低血量光束收割；空战有条件，不算稳定对空。'],
 ['emre','埃姆雷','damage','mid-long','poke','poke burst','longPressure pressure','antiAir burst selfSave','peel','开镜提高射程，手雷和虹吸提供依条件续航；射弹/直射细节需复核。','provisional'],
 ['freja','弗蕾娅','damage','mid-long','poke dive','poke burst','longPressure vertical burst','engage pressure area','remoteSupport','高速爆炸弩箭、疾冲和上升角度；并非持续飞行，远程压制依赖弹道命中。'],
 ['genji','源氏','damage','close-mid','dive','dive burst intercept','engage vertical burst','intercept approach peel selfSave','remoteSupport interceptReliance','位移与反弹帮助切入，只挡可反弹飞射物；光束、控制和离场路线是限制。'],
 ['hanzo','半藏','damage','long','poke','poke burst','longPressure burst','vertical barrierBreak area antiAir','peel','远距离箭矢、视野和高台有价值；弹道不等同稳定直射对空。'],
 ['hudson','哈德逊','damage','mid','dive rush','dive control','engage disrupt','peel cover mobility burst','remoteSupport','飞索、击退、伞和视野干扰，核心射程与可靠性仍需实战核对。','provisional'],
 ['junkrat','狂鼠','damage','close-mid','rush poke','area burst control','area barrierBreak burst','peel disrupt vertical','closeSupport','爆炸物与陷阱压制狭窄区域和推进；对空和远距离直射不足。'],
 ['mei','美','damage','close-mid','rush','rush control area','peel area disrupt','barrier cover longPressure selfSave','closeSupport','减速、冰墙分割和自保；墙也可能阻断己方枪线或治疗。'],
 ['pharah','法老之鹰','damage','mid-long','poke dive','air poke area','vertical area longPressure','peel burst','remoteSupport cover','持续空中角度和火箭压地；对可靠直射敏感，非稳定对空手。'],
 ['reaper','死神','damage','close','rush dive','rush burst sustain','pressure burst selfSave','engage peel','closeSupport approach','贴身爆发自愈、幽灵撤退；射程短，需可靠接近路线。'],
 ['shion','死怨','damage','close-mid','dive rush','dive burst','engage burst','selfSave pressure mobility','remoteSupport','连发手枪和疾冲可突入，远距有效性与摩托实际作用需复核。','provisional'],
 ['sierra','西拉','damage','mid','poke dive','poke area','pressure vertical','antiAir longPressure engage','peel','追踪标记和抓钩扩大可攻击角度；追踪有条件，不等同无条件对空。','provisional'],
 ['sojourn','索杰恩','damage','mid-long','poke','poke burst','longPressure burst vertical','antiAir area mobility','peel','滑铲抢高台与蓄能强力射击；主射和蓄能限制对空稳定性。'],
 ['soldier-76','士兵：76','damage','mid-long','poke','poke','antiAir longPressure pressure','mobility closeHeal burst selfSave','peel','持续直射、疾跑与局部治疗；不是主治疗，缺乏有效硬控。'],
 ['symmetra','秩序之光','damage','close','rush','beam area','beamBypass area','barrierBreak approach cover mobility','closeSupport approach','近距离光束、炮台和传送；需要接近或预先布置，远距持续对空有限。'],
 ['torbjorn','托比昂','damage','mid-long','poke rush','area poke','area pressure','peel antiAir longPressure selfSave','peel','炮台可持续补充区域火力，作用依赖射线与能否被清除；弹道枪非稳定对空。'],
 ['tracer','猎空','damage','close','dive','dive burst','engage mobility selfSave','disrupt burst','remoteSupport','闪现闪回与侧翼牵制；贴身短射程，无法长期代替对空或队友保护。'],
 ['vendetta','斩仇','damage','close','dive rush','dive beam burst','engage vertical pressure','beamBypass burst approach selfSave','remoteSupport approach','大剑与突进提供近身压力；招架消耗能量，远程光束持续性待复核。','provisional'],
 ['venture','探奇','damage','close','dive rush','dive burst area','engage burst area','selfSave disrupt approach','remoteSupport approach','钻地和突刺可安全接近及撤出；短射程和高空目标是限制。'],
 ['widowmaker','黑百合','damage','long','poke','poke burst','antiAir longPressure burst','vertical area','peel remoteSupport','远程狙击主导长枪线；过近或多角度突进会降低输出空间。'],
 // 支援
 ['ana','安娜','support','long','poke dive','antiheal control','remoteHeal mainHeal antiHeal','antiAir peel burstSave closeHeal','peel','远距单体主治疗；睡眠反突有条件，对空需在治疗任务允许时进行。'],
 ['baptiste','巴蒂斯特','support','mid-long','poke rush','poke','mainHeal closeHeal burstSave','antiAir remoteHeal cover vertical pressure','peel','范围治疗与维生装置；分散高空队友覆盖较难，救援装置有冷却可被打掉。'],
 ['brigitte','布丽吉塔','support','close','rush dive','control','peel closeHeal','remoteHeal front cover burstSave','closeSupport','击退和屏障保护，恢复包补远处队友；光环依赖命中及距离，不是远距主治疗。'],
 ['doctrine','血律','support','mid','poke dive','burst','burstHeal mobility','remoteHeal pressure','peel','用户复核：灌注左键以瞬间抬血与输出为主，不计稳定范围治疗；中距治疗覆盖仍待核对。','provisional'],
 ['illari','伊拉锐','support','mid-long','poke','poke burst','longPressure closeHeal','antiAir peel remoteHeal mainHeal','peel','充能远距火力与中距治疗光束/光塔；塔可被清除，覆盖依赖站位。'],
 ['jetpack-cat','飞天猫','support','mid','dive','airMobility airAssist control','vertical mobility','antiAir remoteHeal closeHeal peel burstSave','cover remoteSupport','用户复核：可视为半个空中输出，能有效限制法老之鹰，计可靠辅助对空；其余治疗覆盖仍待确认。','provisional'],
 ['juno','朱诺','support','mid','rush dive','poke','mainHeal remoteHeal speed','closeHeal vertical mobility burstSave','peel','远近中距治疗与环域加速；治疗/输出受视野和技能节奏限制。'],
 ['kiriko','雾子','support','mid-long','dive poke','poke','remoteHeal mainHeal cleanse burstSave','peel mobility vertical burst','peel','纸符治疗、铃净化短时保护；铃与瞬移有冷却，苦无不是持续对空。'],
 ['lifeweaver','生命之梭','support','mid-long','poke dive','', 'remoteHeal burstSave','peel vertical mobility mainHeal','peel','单体治疗、拉回保护与平台；大范围持续治疗主要受大招及位置影响。'],
 ['lucio','卢西奥','support','close','rush dive','control','speed peel closeHeal','mobility burstSave','closeSupport','范围治疗、加速与击退；距离限制覆盖分散高台和双飞，不能独自替代主治疗。'],
 ['mercy','天使','support','mid','poke dive','airMobility','remoteHeal boost','mobility burstSave','peel cover','单体随队治疗与增伤不能常态并行，复活有风险；并非直接空中输出压力。'],
 ['mizuki','瑞稀','support','mid','rush poke','control','closeHeal peel','remoteHeal intercept burstSave mainHeal','peel','弹跳治疗、锁链和资源治疗；结界拦截射弹属条件，范围与吞吐需复核。','provisional'],
 ['moira','莫伊拉','support','close-mid','rush','beam','mainHeal closeHeal selfSave','area mobility pressure','closeSupport','近距多人治疗、自保与资源续航；远距持续治疗、净化和硬控不足。'],
 ['sombra','黑影','support','close-mid','dive rush','control','mobility disrupt','closeHeal selfSave','remoteSupport','用户复核：Shift 和右键的治疗距离不算远，不计远程治疗；按当前支援职责，而非旧版输出黑影分类。','provisional'],
 ['wuyang','无漾','support','mid','poke rush','control','remoteHeal mainHeal','closeHeal peel burstSave mobility','peel','单体水泉资源治疗与增疗击退，保护水球依赖冷却；分散多人覆盖需核对。','provisional'],
 ['zenyatta','禅雅塔','support','long','poke','poke burst','longPressure boost','remoteHeal antiSustain peel burstSave','peel','易伤促进集火，单体持续治疗和大招救援；常规多人治疗少、缺逃生。']
];
const cards=Object.freeze(Object.fromEntries(rows.map(r=>[r[0],make(...r)])));
const labels=Object.freeze({
 front:'稳定前线',barrier:'屏障掩护',intercept:'拦截飞射物',cover:'枪线掩护',engage:'可靠切入',vertical:'垂直接近',
 approach:'安全接近',disrupt:'打乱阵型',peel:'后排保护',antiAir:'可靠对空',longPressure:'远程压制',
 pressure:'正面压力',barrierBreak:'破盾火力',barrierBypass:'越过屏障',beamBypass:'绕过射弹拦截',
 area:'区域封锁',burst:'爆发集火',antiHeal:'限制治疗',antiSustain:'削弱续航',cleanse:'净化',
 remoteHeal:'远程治疗覆盖',closeHeal:'局部范围治疗',mainHeal:'持续主治疗',burstSave:'应急保护',burstHeal:'瞬间抬血',
 speed:'团队加速',sustain:'自体续航',mobility:'机动转点',boost:'输出增益',selfSave:'自身撤离/自保'
});
const threatLabels=Object.freeze({air:'空中输出',airMobility:'空中机动（非直接输出）',airAssist:'辅助空中压力',dive:'突进',poke:'远程枪线',rush:'抱团推进',barrier:'屏障',intercept:'射弹拦截',beam:'光束',sustain:'高续航',antiheal:'禁疗',burst:'爆发',control:'控制',area:'区域封锁'});
if(typeof module!=='undefined')module.exports={cards,labels,threatLabels};
if(typeof window!=='undefined')window.OWPickCapabilityCards={cards,labels,threatLabels};
