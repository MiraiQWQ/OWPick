@echo off
chcp 65001 >nul
rem OWPick 桌面版：双击启动。游戏里按住 Tab 再按 P 截图识别，推荐显示在游戏画面上
cd /d "%~dp0desktop"
if not exist "node_modules\electron\dist\electron.exe" (
  echo 第一次运行，正在安装桌面版需要的组件（大约 100 MB，只装一次）……
  where npm >nul 2>nul || (echo 没找到 Node.js：请先到 https://nodejs.org 安装 LTS 版，再双击这个文件 & pause & exit /b 1)
  call npm install || (echo 安装失败，检查一下网络后再试 & pause & exit /b 1)
)
start "" "node_modules\electron\dist\electron.exe" . %*
