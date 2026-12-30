# OWPick：守望先锋选英雄助手

截一张 Tab 记分板，自动认出双方英雄和地图，告诉你这局该选谁、要不要换人。

[![在线使用](https://img.shields.io/badge/在线使用-网页版-f99e1a)](https://miraiqwq.github.io/OWPick/)
[![下载桌面版](https://img.shields.io/github/v/release/MiraiQWQ/OWPick?label=下载桌面版&color=2a7fff)](https://github.com/MiraiQWQ/OWPick/releases/latest)
[![数据每日更新](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/update-data.yml?label=克制数据)](https://github.com/MiraiQWQ/OWPick/actions/workflows/update-data.yml)
[![自动测试](https://img.shields.io/github/actions/workflow/status/MiraiQWQ/OWPick/test.yml?label=自动测试)](https://github.com/MiraiQWQ/OWPick/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

| 游戏里按 Tab+I，推荐直接显示在画面上 | 主界面示意（旧版） |
|---|---|
| <img src="docs/images/overlay.png" width="320" alt="桌面版悬浮窗"> | <img src="docs/images/desktop-main.png" width="520" alt="桌面版主界面"> |

## 能做什么

- **自动认阵容**：截图里自动找头像位置，认出双方英雄，5v5 / 6v6 都行；阵亡头像、超宽屏、只截记分板也能认。认错点一下改正，以后就记住了。
- **自动认地图**：读右上角的地图名（国服中文、英文客户端都支持）。
- **克制推荐**：按对面阵容推荐英雄，同时考虑地图胜率、队友搭配、版本强度、阵容风格，还有你自己常玩的英雄。
- **开局推荐**：刚开局对面还是问号时，优先推荐地图强势英雄；没有突出候选则参考版本强势，对面定了再按克制推荐。
- **按段位看强度**：可以选段位区间（比如钻石 ~ 宗师），版本强度改用暴雪官网这些段位的胜率，默认全部段位。
- **换人建议**：自动认出记分板上你自己那一行，告诉你现在的英雄要不要换、换成谁；对面换人了也会提醒。
- **英雄资料**：每个英雄的上手要点、站位、克制关系、最近补丁、威能怎么选。
- **数据每天更新**：克制数据来自真实对局统计，每天自动更新，新英雄自动出现。数据标签写着是几天前的，超过 3 天没更新会变黄提醒。
- **国内网络也好用**：连不上 GitHub 时自动改从 jsDelivr 拿克制数据；认地图用的文字识别组件随程序自带，不用连国外网站。
- **个人配置与反馈**：在「我的」设置段位、英雄池、推荐偏好；意见反馈直达 [GitHub Issues](https://github.com/MiraiQWQ/OWPick/issues)。
- **桌面版一键更新**：有新版本会提醒，点一下「下载并更新」就自动下载、重启装好，不会偷偷下载；记录和设置都在。

## 怎么用

**网页版**（不用安装，手机、电脑都能看）

1. 打开 https://miraiqwq.github.io/OWPick/ （推荐 Chrome 或 Edge）。
2. 游戏里按住 Tab，截图（PrintScreen 或 Win+Shift+S）。截图前要先按一下游戏里呼出鼠标光标的键，不然会弹出 Windows 的菜单。
3. 切回网页，会自动读剪贴板里的截图，几秒内给出推荐。第一次浏览器会问能不能读剪贴板，点「允许」。

**桌面版**（Windows，不用切出游戏）

1. 到 [Releases](https://github.com/MiraiQWQ/OWPick/releases/latest) 下载 `OWPick-Setup-版本号.exe`，双击安装（可以自己选安装位置）。以后双击 OWPick 时 Windows 会问「是否允许」，点「是」（要用管理员身份运行，原因见下面）。有新版本会提醒，点一下「下载并更新」就装好。
2. 游戏设成**无边框窗口**模式。
3. 游戏里**按住 Tab，再按 I**，推荐会显示在画面左边的小框里；按住 Tab 再按 K 可以再看一眼。主界面也支持点击「粘贴」或 Ctrl+V 识别剪贴板里的记分板截图。

更多用法（自动读截图文件夹、英雄池、我的标注、桌面版各项设置）见 **[使用说明](docs/使用说明.md)**；推荐分具体怎么算见 **[推荐算法](docs/推荐算法.md)**。

## 常见问题

**会不会封号？**
OWPick 只截屏，在自己的窗口里显示结果，不读游戏内存，也不改游戏文件，和 OBS 录屏、Discord 叠加层是一类东西。但暴雪和网易都没有官方表态允许这类工具，要不要用请自己判断。

**运行安装包时 Windows 提示「已保护你的电脑」？**
程序没有付费的数字签名，第一次运行会这样提示。点「更多信息 → 仍要运行」就行。

**以前用的是 `OWPick.exe`（1.2.3 及更早），怎么升级？**
先右键托盘图标「退出 OWPick」，再运行新的 `OWPick-Setup-版本号.exe` 装上，装好后旧的 `OWPick.exe` 可以删掉。记录、标注和设置都在 `%APPDATA%\owpick-desktop`，不会丢；开了开机自启的，第一次打开新版时会自动改成启动新版。以后有新版本会提醒，点一下就更新，不用再手动换。

**怎么卸载？**
在 Windows「设置 → 应用」里卸载 OWPick，开机任务会一起删掉。记录和设置留在 `%APPDATA%\owpick-desktop`，不想要可以手动删掉这个文件夹。

**为什么一定要用管理员身份运行？**
游戏以管理员身份运行时，没有管理员权限的程序听不到游戏里的按键，快捷键就没反应。所以从 1.3.0 起，双击 OWPick 时 Windows 会自己弹出「是否允许」的确认框，点「是」就行。

**为什么悬浮窗盖不到游戏上？**
游戏要用无边框窗口模式。独占全屏时，任何窗口都盖不到游戏上面。

**我的数据存在哪？会上传吗？**
截图只在你自己电脑上识别，不上传。网页版的记录和标注存在当前浏览器里；桌面版存在 `%APPDATA%\owpick-desktop`，换新版不会丢。联网只用来下载克制数据（连不上 GitHub 时自动改从 jsDelivr 下载）、英雄名单和新版本；认地图用的文字识别组件随程序自带，不用联网。

**认错了怎么办？**
点认错的格子，选对的英雄。程序会记住这个头像，下次就认得了。黄色框表示没把握，需要看一眼；绿色框不用管。

## 数据来源与鸣谢

- 克制、胜率、梯队、队友搭配、地图胜率：[Counterwatch](https://www.counterwatch.gg/)
- 分段位的英雄胜率 / 出场率：[暴雪官网英雄统计](https://overwatch.blizzard.com/en-us/rates/)
- 英雄名单：[OverFast API](https://overfast-api.tekrop.fr)
- 技能、威能、补丁说明：[守望先锋国服官网](https://ow.blizzard.cn/heroes/)、暴雪官网
- 繁简转换词典：[OpenCC](https://github.com/BYVoid/OpenCC)（Apache-2.0）
- 截图认地图：[Tesseract.js](https://github.com/naptha/tesseract.js)（Apache-2.0）
- 桌面版：[Electron](https://www.electronjs.org/)、[uiohook-napi](https://github.com/SnosMe/uiohook-napi)、[electron-updater](https://www.electron.build/auto-update)

## 免责声明

OWPick 是玩家自己做的非官方工具，和暴雪娱乐、网易没有任何关系。《守望先锋》及其中的英雄名、头像、技能、地图等内容的版权归暴雪娱乐所有。推荐结果只是基于统计数据的参考，不保证胜率。

## 开发

网页版是纯静态页面，没有构建步骤；桌面版用 Electron，打包成 NSIS 安装包。自动测试只用 Node 自带的测试功能，`node --test "tests/*.test.js"` 就能跑，每次推送 GitHub 上也会自动跑。本地运行、更新数据、训练头像识别、打包发布见 **[开发说明](docs/开发.md)**，设计思路和识别算法细节见 [项目书](docs/项目书.md)。

代码使用 [MIT 许可证](LICENSE)。
