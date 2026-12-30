# OWPick 3.0.0-alpha · 能力驱动的多方向推荐（独立实验）

> 本分支基于已公开的 2.1.0。实验代码只接入本 alpha 分支的网页、桌面主界面和悬浮窗；main 及已发布 2.1.0 不变，不打包、不发布。所有战术分类仍为初稿，需用户逐张复核及更多对局审查。

## 思路

先比较整支队伍，而不是把一个英雄对五名敌人的克制分简单相加。

1. 读取双方所有已识别英雄的能力卡。每张卡区分主要能力、辅助／条件能力、威胁、阵容风格、限制。未知与未核对能力不按“没有”处理。
2. 按双方组合生成战术需求：对空、反突进、屏障和射弹拦截、禁疗、续航、治疗覆盖、有效枪线、接近方式等。地图环境作为已知条件输入，不假设具体点位，未选择攻、防。
3. 对同职责候选重新评估换人后的整队，列出补齐需求、丢失能力、风险、仍未解决的重要威胁。
4. 同一战术方向只选一名首选，其他同方向英雄列作备选。最多三个不同方向；如果只有一个或没有合适方向，明确显示，不凑数。存在代价但没有关键功能损失的方向可以作为“权衡”方案，不作为确定换人。候选不能跨职责或超出严格英雄池。
5. 旧数据继续读取 2.1.0 的原始计算。Counterwatch、CounterPickGG、OW Counters 的对位证据用来验证、标示冲突；段位、地图、版本、搭配、熟练度采用现有数据，在战术组别、收益、证据相同后参与排序。数据不能把严重缺口候选变为首选，也不能因为数值大就抹掉损失。对位统计不是实际胜率。

### 输出示意

敌方有法老之鹰与猎空时，同职责输出候选可能提供“对空”与“保护后排”两个方向，而不是输出三个长枪。每个方向显示 `gains` / `costs` / `remaining` / `conditions` / `evidence`。未解决的关键问题会降低该方案的确定性，需要其他队友补偿。

### 源数据及许可

- 2.1.0 的 `data.json` 55 名英雄职责、基础技能事实，来自暴雪/国服官网和 OverFast。当前分类按 2026-12-30 快照核对，绝不把旧版输出黑影标签沿用到当前支援黑影。
- [暴雪英雄页](https://overwatch.blizzard.com/en-us/heroes/)；[OW Companion 武器](https://github.com/bdbais/ow-companion/blob/master/dataset/weapons-parsed.json)、[治疗](https://github.com/bdbais/ow-companion/blob/master/dataset/healing-parsed.json)、[解析审查](https://github.com/bdbais/ow-companion/blob/master/dataset/review.md) 是事实核对资料。代码 MIT，来自 Wiki 的资料可能按 CC BY-SA 授权；本实验不导入其代码、整份数据、原文或图片，战术标签与逻辑为项目自写。
- 当前用户复核纠正了血律、飞天猫、黑影：血律不是稳定范围治疗，以瞬抬和打人为主；飞天猫可作半个空中输出，能有效辅助对法老之鹰；黑影不属远程治疗。仅用户明确校正的字段升级可信程度，不自动验证其它标签。

### 逐个对位显示与任务冲突

对所有已识别敌人分别显示绿色 ▲、红色 ▼ 或灰色 —。主要机制及明确旧对位证据优先；若只有次要相反机制，不与主要方向等权，但完整详情保留。多个关键需求由同一个英雄覆盖时，标注任务共享注意力/技能限制。换人削弱原有协同突进、抱团推进、交叉枪线时列作风险，不假设一定有利。

地图使用少量明确的大范围地形倾向，当前实际点位和攻守未知时不作硬性判断。允许保留同功能的旧对位优化，仅限无战术损失、没有条件风险且已知证据支持。

### 文件

- `../core/capability/hero-capabilities.js`：55 名英雄初稿，独立数据结构。
- `../core/capability/team-capability-engine.js`：需求、覆盖、前后对比、多方向候选。
- `../core/capability/legacy-evidence-adapter.js`：对接当前 2.1.0 的真实 `evalHero`，不修改状态/数据。
- `simulate-capability-alpha.js`：固定种子的 100 场完整合成阵容，80 场 5v5 + 20 场 6v6，输出完整文本供人工复核，不模拟胜负。
- `../docs/能力卡3.0-alpha.md`：55 张能力卡可读目录。
- `../tests/tactical-alpha.test.js` 和 `../tests/tactical-bridge.test.js`：行为、证据与约束测试。

### 运行

```sh
node --test tests/tactical-alpha.test.js tests/tactical-bridge.test.js
node prototype/simulate-capability-alpha.js > tactical-alpha-100.json
```

示例：

```js
const {rankCandidates}=require('./core/capability/team-capability-engine');
rankCandidates(['winston','reaper','genji','ana','mercy'],
 ['dva','pharah','tracer','lucio','kiriko'],1,{map:'unknown'});
```

### 暂未纳入

当前战术卡不计算技能实时冷却、实际站位或命中率。较新英雄以及部分作用范围仍待验证。无自己英雄、开局或 6v6 跨职责换人时桥接返回提示，保留现有 2.1.0 逻辑；地图三类仅为测试时显式的环境条件，尚未绑定自动地图点位识别。攻防选择留后续版本。本实验不能代表真实对局胜率，不能用合成测试的通过率宣传推荐准确率。正式接入前需进行逐场文字审核、界面与性能验证。

### 战术可行性筛选

候选先比较实际暴露方式：正面短手易被持续火力和区域控制叠加压制；后排支援面对多切入；空中英雄面对多名可靠对空。再查队友是否存在分别能应对这些对手的明确证据或能力，不能把同一个队友的支援同时当成多份补偿。高风险候选不进方向首选，有条件的风险明示。保留同职责、原英雄池、开局回退和旧资料。不是对单个英雄硬编码克制。
