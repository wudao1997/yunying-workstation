@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "release\云映工作台\云映工作台.exe" (
  echo 未找到工作台程序，请先运行 npm run package。
  pause
  exit /b 1
)
start "" "%~dp0release\云映工作台\云映工作台.exe"
