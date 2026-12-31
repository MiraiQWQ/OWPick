# OWPick 3.0.0 · 守望先锋选人助手

截一张 Tab 记分板，OWPick 就能识别双方阵容，告诉你当前英雄好打谁、怕谁，以及换人能解决什么问题。支持网页版和 Windows 桌面版，无需登录。

> **建议优先使用 5v5。6v6 开发中，推荐可能不准。** 6v6 暂缓开发，现有识别、推荐和查克星功能仍可使用。

[![在线使用](https://img.shields.io/badge/在线使用-网页版-f99e1a)](https://miraiqwq.github.io/OWPick/)
[![下载桌面版](https://img.shields.io/github/v/release/MiraiQWQ/OWPick?label=下载桌面版&color=2a7fff)](https://github.com/MiraiQWQ/OWPick/releases/latest)
[![数据每日更新](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/update-data.yml?label=克制数据)](https://github.com/MiraiQWQ/OWPick/actions/workflows/update-data.yml)
[![自动测试](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/test.yml?label=自动测试)](https://github.com/MiraiQWQ/OWPick/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[下载 Windows 桌面版](https://github.com/MiraiQWQ/OWPick/releases/latest)**　|　**[打开网页版](https://miraiqwq.github.io/OWPick/)**　|　**[意见反馈](https://github.com/MiraiQWQ/OWPick/issues)**

## 界面预览

<p align="center">
  <img src="docs/images/desktop-main-300.webp" width="820" alt="OWPick v3.0.0 桌面本局：左我方、中对位推荐与机制提示、右敌方">
</p>

<p align="center">桌面版「本局」：三栏实战界面，中间直接展示当前英雄综合对位分、好打 / 难打清单、机制提示与换人建议，明细表格按需展开。示例阵容为手动录入。</p>

<p align="center">
  <img src="docs/images/profile-300.webp" width="760" alt="OWPick v3.0.0 我的：段位区间、推荐偏好与个人英雄池">
</p>

<p align="center">桌面版「我的」：集中管理段位区间、推荐偏好、个人英雄池与对局使用记录。</p>

## 能做什么

- **自动识别**：从 Tab 记分板识别双方英雄、自己的位置、人数和地图。识别不准时可手动改正；5v5 在完整职责图标可识别时，未选英雄也能自动筛选到自己的职责。
- **5v5 对位**　结合对位击杀、韩服分段胜率、同场死亡和已核实的技能机制。可以按段位筛选，指定段位缺数据时会明确提示。
- **换人判断**　标出「我」后，综合榜通常列出平均提升至少 `2` 分的英雄。当前分数不高于 `0`、提升至少 `4` 分且双方数据完整时，通常会建议换人。换后可能失去关键能力时，提醒你先和队友协调。
- **实战提醒**　遇到双飞、长枪、突进或高续航阵容时，结合队友已有能力指出应对人选。「专项备选」可以低于 2 分门槛，单独展示。已知地图可提示长枪线、高台和拐角。提醒不改变综合分。
- **单敌查克星**：在网页或桌面「本局」点敌方头像或按主键盘 `1–5`（6v6 到 `6`），即可查看当前职责下综合占优（`> +0.5`）的前五名克星；桌面版支持游戏中直接按 `Tab+1~6` 或 `Tab+1` 轮换查询。
- **我的与对局记录**：管理段位区间、推荐偏好、英雄池及对局快照；开启「只看我的英雄池」后严格限定在池内。
- **英雄资料与威能**：点击任意英雄查看上手要点、站位、全英雄综合对位明细、技能机制参考、搭档、最近补丁改动和威能推荐。
- **游戏内悬浮窗**：不必切出游戏就能看推荐，可设置位置、大小、显示时间与详细程度，支持主动允许录屏捕获或打开独立直播窗口。
- **数据更新与自动启动**：数据每日尝试自动更新；桌面版开游戏自动启动默认开启，开机自启默认关闭。新版本只提示，用户确认后下载更新。

## 快速开始

### 桌面版（Windows）

1. 在 [Releases](https://github.com/MiraiQWQ/OWPick/releases/latest) 下载 `OWPick-Setup-版本号.exe` 并安装。
2. 将游戏显示模式设为 **无边框窗口**。运行 OWPick 时若 Windows 请求管理员权限，按提示允许。
3. 游戏中按住 **Tab** 打开记分板，再按 **I**，即可截图识别并在悬浮窗查看推荐。按 **Tab+K** 可以重新显示或隐藏悬浮窗。识别后按住 **Tab** 再按主键盘 **1–5**（6v6 到 **6**），悬浮窗在综合推荐下方显示对应敌人的克星。「设置 → 快捷键 → 游戏内查克星」也可选 **Tab+1 轮换**，按记分板顺序循环查看，跳过空位。游戏也会收到数字键，若有冲突可关闭。
4. 也可以打开主界面的「本局」，点击「截图识别」「粘贴」或直接按 **Ctrl+V**；手动粘贴非记分板图片不会覆盖原阵容。
5. 根据需要在「我的」设置段位和英雄池，在设置页调整悬浮窗及快捷键。

### 网页版（无需安装）

1. 打开 [在线网页版](https://miraiqwq.github.io/OWPick/)，推荐 Chrome 或 Edge。
2. 游戏中打开记分板并截图（PrintScreen 或 Win+Shift+S）。
3. 切回网页自动读取剪贴板（首次需授权），也可 Ctrl+V、选择图片或拖入截图。支持自动读取截图文件夹（Chrome / Edge）。

详细操作参见 **[使用说明](docs/使用说明.md)**。

## 推荐依据与数据边界

- **综合分怎么看**　高于 `+0.5` 为好打，低于 `−0.5` 为难打，其余为均势。分数反映英雄对位倾向，不能当作单场胜率。展开明细可核对各项数据和技能影响。
- **识别不完整时**　未识别敌人时等待截图或手动选择。未标记「我」时仅展示选人参考。
- **6v6（开发中）**　仅使用本模式全段位实测，缺双向击杀时显示「数据不足」。选「全部」时保留唯一支援或重装。可手动指定其他职责查看，最多 2 名重装。
- **机制纠偏自动防过期**：已核实的技能机制纠偏在任一方出现更新的当前模式或通用平衡补丁后会自动暂停加分、等待复核。

详见[推荐算法](docs/推荐算法.md)、[两组 48 局复核](docs/lineup-practice/README.md)和[三组千局模拟](docs/recommend-1000/modes.md)。

## 常见问题

**会不会封号？**  
OWPick 只在用户主动触发时截屏（桌面版），在自身窗口展示识别结果，不读游戏内存、不修改游戏文件、不向游戏注入代码。暴雪与网易没有正式确认这类工具获准使用，请自行判断。

**为什么 Windows 要求管理员权限？**  
游戏以管理员身份运行时，非管理员进程可能接收不到游戏中的快捷键。桌面版启动时会请求管理员权限。安装包尚无数字签名，请只从本项目的 GitHub Releases 下载，核对来源再运行。

**悬浮窗为什么不显示？**  
请使用无边框窗口模式；独占全屏时悬浮窗可能无法盖到游戏画面。直播软件只捕获游戏时，可以单独添加 OWPick 直播窗口作为捕获源。

**如何更新或卸载？**  
已有桌面版会提示「有新版本」，点击「下载并更新」即可。1.2.3 及以前的便携版，请先退出托盘再安装新版。卸载可通过 Windows 设置操作，程序会清理自启动任务。

**我的数据会上传吗？**  
截图、英雄池、对局记录和自己的头像标注在本地处理、保存。桌面版数据固定在 `%APPDATA%\owpick-desktop`，升级不会丢失；网页版数据存在当前浏览器。联网用于更新数据、检查版本和名单等，不自动上传游戏截图。反馈会跳转 GitHub Issues，用户自行提交，内容公开。

**识别错了怎么办？**  
在双方阵容里点击对应格子选择正确英雄，程序会记住你手动纠正的头像。黄色框表示需要确认。

## 反馈与开发

- [提交 Bug 或功能建议](https://github.com/MiraiQWQ/OWPick/issues)：建议附上版本、使用模式（网页版 / 桌面版）、复现步骤和问题截图。请先遮挡个人信息。
- [版本发布与更新说明](https://github.com/MiraiQWQ/OWPick/releases)
- [开发说明](docs/开发.md) · [项目设计](docs/项目书.md)

网页版是纯静态页面，桌面版采用 Electron + NSIS；识别与推荐核心代码共用。测试可运行 `node --test "tests/*.test.js"` 与 `python -m unittest discover -s tests -p test_update_data.py`。

## 数据来源与鸣谢

- [Nexon 守望先锋韩国官网](https://overwatch.nexon.com/hero/rate/reaper)：5v5 竞技模式分段位对阵胜率统计。
- [Counterwatch](https://www.counterwatch.gg/)：对位击杀与同场死亡统计、版本强度、队友搭配与地图数据。
- [暴雪官网英雄统计](https://overwatch.blizzard.com/en-us/rates/)：按段位与地图的英雄整体统计。
- [守望先锋国服官网](https://ow.blizzard.cn/heroes/) 与暴雪官网：技能、威能、补丁说明。
- [OverFast API](https://overfast-api.tekrop.fr)：英雄名单及资料。
- [OpenCC](https://github.com/BYVoid/OpenCC)、[Tesseract.js](https://github.com/naptha/tesseract.js)、[Electron](https://www.electronjs.org/)、[uiohook-napi](https://github.com/SnosMe/uiohook-napi) 与 [electron-updater](https://www.electron.build/auto-update)。

## 免责声明与许可证

OWPick 是玩家开发的非官方工具，与暴雪娱乐、网易无关。《守望先锋》及其英雄、头像、技能和地图等内容的版权归原权利人所有。推荐仅供参考，不保证胜率或账号安全。

项目代码使用 [MIT 许可证](LICENSE)。
