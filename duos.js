/* 6v6 双坦搭配：两个坦克在同一队时配不配（经验分，大约 -3 ~ +3，意思和搭档数据一样：同队大概多赢 / 少赢几个百分点；推荐分里 × 1.5）。
   只在 6v6 用。5v5 一队只有一个坦克，Counterwatch 的搭档数据里坦克 + 坦克的组合样本极少、不可信，6v6 下不用那份。
   算法（OW.data.duo）：
   1. pairs 里写了这一对，就用写的分；
   2. 没写的，按“主坦 / 副坦”分工 + 打法风格算：
      主坦 + 副坦 +1，主坦 + 主坦 -1（都想站前排、都想开盾），副坦 + 副坦 -0.5（没人扛线）；
      两人打法风格一致（comps.js 里偏同一种）再 +0.5，风格不同（比如一个抱团一个突进，各打各的）再 -0.5。
   想调某一对就在 pairs 里加一行；新英雄没写 type 的按子职业猜（stalwart 当主坦，其余当副坦）。 */
window.OWPICK_DUOS = {
  // main = 主坦（站前排、开盾 / 开团、带节奏），off = 副坦（保护、补伤害、配合主坦）
  type: {
    'reinhardt':     'main',
    'orisa':         'main',
    'sigma':         'main',
    'ramattra':      'main',
    'winston':       'main',
    'wrecking-ball': 'main',
    'junker-queen':  'main',
    'domina':        'main',
    'zarya':         'off',
    'dva':           'off',
    'roadhog':       'off',
    'doomfist':      'off',
    'hazard':        'off',
    'mauga':         'off',
    'dmon':          'off',
  },
  // 经典组合（顺序无所谓）
  pairs: [
    ['reinhardt',     'zarya',         3],    // 抱团推进的标准双坦
    ['winston',       'dva',           3],    // 突进的标准双坦
    ['wrecking-ball', 'dva',           2.5],  // 球 + D.Va 突进
    ['orisa',         'sigma',         2],    // 双盾远程消耗
    ['ramattra',      'zarya',         2],    // 抱团推进
    ['junker-queen',  'zarya',         1.5],
    ['sigma',         'roadhog',       1.5],
    ['reinhardt',     'dva',           1],
    ['sigma',         'zarya',         1],
    ['winston',       'wrecking-ball', 0.5],  // 双突进，能打但都很吃配合
    ['winston',       'doomfist',      1],
    ['reinhardt',     'winston',       -1.5], // 一个要抱团一个要突进，节奏对不上
    ['reinhardt',     'wrecking-ball', -1.5],
    ['sigma',         'winston',       -1],
    ['orisa',         'winston',       -1],
  ],
};
