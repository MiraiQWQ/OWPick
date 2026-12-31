# OWPick · 守望先锋选人助手

截图识别双方阵容，按敌方英雄的对位分给出选人和换人建议。支持个人英雄池、5v5 和 6v6，无需登录。

[![在线使用](https://img.shields.io/badge/在线使用-网页版-f99e1a)](https://miraiqwq.github.io/OWPick/)
[![下载桌面版](https://img.shields.io/github/v/release/MiraiQWQ/OWPick?label=下载桌面版&color=2a7fff)](https://github.com/MiraiQWQ/OWPick/releases/latest)
[![数据每日更新](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/update-data.yml?label=克制数据)](https://github.com/MiraiQWQ/OWPick/actions/workflows/update-data.yml)
[![自动测试](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/test.yml?label=自动测试)](https://github.com/MiraiQWQ/OWPick/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[下载 Windows 桌面版](https://github.com/MiraiQWQ/OWPick/releases/latest)**　|　**[打开网页版](https://miraiqwq.github.io/OWPick/)**　|　**[意见反馈](https://github.com/MiraiQWQ/OWPick/issues)**

## 界面预览

<p align="center">
  <img src="docs/images/desktop-main-210.webp" width="820" alt="OWPick v2.1.0 桌面本局：左侧阵容、右侧换人建议与推荐">
</p>

<p align="center">桌面版「本局」：双栏实战界面，优先展示换人结论和前三名推荐；详细依据、截图与逐个应对可展开。示例阵容为手动录入。</p>

| 我的 · 个性化设置 | 英雄池 · 常用英雄 |
|:---:|:---:|
| <img src="docs/images/profile-210.webp" width="410" alt="段位与推荐偏好"> | <img src="docs/images/hero-pool-210.webp" width="410" alt="个人英雄池"> |

## 能做什么

- **自动识别**：从 Tab 记分板识别双方英雄、自己的位置、人数和地图。识别不准时可手动改正；5v5 在完整职责图标可识别时，你未选英雄也能筛选到自己的职责。
- **克制与换人推荐**：只看已识别敌人的 Counterwatch 对位分，所有人权重相同。互杀占比比其他同职责英雄面对同一对手时的平均值高至少 5 个百分点，且对位分至少 +3，才标为克制。按高出均值的幅度排序。按最佳替代英雄的平均对位分提升判断。低于 2 分继续使用，达到 2 分可考虑换人，达到 4 分建议换人。当前平均分大于 0，或当前英雄、首选中任一缺分时，最多提示可以考虑换人。识别至少两名敌人时，允许缺一项对位分，只平均已知项。综合推荐按平均分排序，已选英雄时要求提升至少 2 分。前两名未克制的敌人中，若有其他候选对其对位分至少 +6、互杀占比高出同职责均值至少 10 个百分点，第三格展示单项分最高的针对选择。已选英雄时，针对选择的平均分不得低于当前英雄，标为「仅针对 XX」，不影响留换判断。否则第三格仍按综合排名推荐。
- **我的**：管理段位、推荐偏好、英雄池及对局记录。熟练度参考本机的使用记录；开启严格英雄池后，只推荐你会玩的英雄。
- **英雄资料与威能**：查看英雄技能、站位、克制依据、最近改动和威能推荐。
- **游戏内悬浮窗**：不必切出游戏就能看推荐，可设置位置、大小、显示时间与详细程度。可主动允许录屏捕获，或打开独立直播窗口。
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

对位分不是胜率。未识别敌人时等待截图或手动选择。未标记自己时展示选人参考。5v5 和 6v6 按模式取数，6v6 缺少单项时沿用 5v5 数据。

分段位英雄胜率来自暴雪官方统计；直接对位尚无覆盖所有段位的可靠完整数据，因此当前不声称拥有实测的分段位克制矩阵。对局内建议仅供玩家决策参考。

更多细节见[推荐算法](docs/推荐算法.md)。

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

- [Counterwatch](https://www.counterwatch.gg/)：对位统计、版本强度、队友搭配与地图数据。
- [暴雪官网英雄统计](https://overwatch.blizzard.com/en-us/rates/)：按段位与地图的英雄整体统计。
- [CounterPickGG](https://counterpickgg.com/) 与 [OW Counters](https://owcounters.divon.eu/)：对位经验核对参考。
- [守望先锋国服官网](https://ow.blizzard.cn/heroes/) 与暴雪官网：技能、威能、补丁说明。
- [OverFast API](https://overfast-api.tekrop.fr)：英雄名单及资料。
- [OpenCC](https://github.com/BYVoid/OpenCC)、[Tesseract.js](https://github.com/naptha/tesseract.js)、[Electron](https://www.electronjs.org/)、[uiohook-napi](https://github.com/SnosMe/uiohook-napi) 与 [electron-updater](https://www.electron.build/auto-update)。

## 免责声明与许可证

OWPick 是玩家开发的非官方工具，与暴雪娱乐、网易无关。《守望先锋》及其英雄、头像、技能和地图等内容的版权归原权利人所有。推荐仅供参考，不保证胜率或账号安全。

项目代码使用 [MIT 许可证](LICENSE)。
