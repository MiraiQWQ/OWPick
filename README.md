# OWPick：守望先锋截图识别阵容 + 克制推荐

## 使用
1. 打开 https://miraiqwq.github.io/OWPick/ ，或者双击本地的 `index.html`（用 Chrome 或 Edge）。
2. 游戏里按 Tab 打开记分板，截图（PrintScreen 或 Win+Shift+S），回到网页按 **Ctrl+V**。
3. **第一次使用**会弹出校准：用鼠标依次框出「我方第 1 个、我方最后 1 个、敌方第 1 个、敌方最后 1 个」头像，然后保存。头像太小可以把缩放调到 200%。
4. 刚开始网页还不认识英雄，点一下每个格子，在弹出的英雄列表里选（可以输入中文或英文名搜索），选完会自动跳到下一个空格子，网页会记住这个头像。打几局之后常见英雄基本都能自动认出。
5. 右边会按你选的位置（坦克/输出/支援）推荐克制当前敌方阵容的英雄。

建议游戏用**无边框窗口**模式，截图更方便。

## 数据更新
- `data.js` / `data.json` 由 `update_data.py` 生成：
  - 英雄名单来自 [OverFast API](https://overfast-api.tekrop.fr)
  - 克制分数来自 [Counterwatch](https://www.counterwatch.gg/stats/overwatch/counters) 的 5v5 对局统计。正数表示前者克后者。
- 更新本地数据：

  ```powershell
  python update_data.py
  ```

- 联网自动更新：GitHub Actions 每天北京时间 04:17 自动运行 `update_data.py`，把新的 `data.json` 提交回仓库。网页默认会从 `https://miraiqwq.github.io/OWPick/data.json` 拉取最新数据（最多等 5 秒，不影响先使用），取不到就用本地的 `data.js`。在「设置」里可以改成别的地址。
- 也可以在仓库的 Actions 页面手动运行「每日更新克制数据」。
- 网页还会联网检查英雄名单。发现新英雄会自动加进英雄列表，但在重新运行脚本之前，新英雄没有克制数据。
- 新英雄的国服译名要在 `update_data.py` 的 `CN` 表里补上，没补的先显示台服名。样本不足的英雄可以在 `MANUAL` 里填估算值（目前只有哈德逊）。

## 头像模板
模板只保存在当前浏览器里。在「设置」里可以导出备份，也可以导入朋友导出的模板文件。分辨率和游戏界面相同时，朋友的模板可以直接用。
