@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "PY_CMD="
if exist "D:\File\Anaconda\python.exe" set "PY_CMD=D:\File\Anaconda\python.exe"
if not defined PY_CMD if exist "D:\ProgramData\anaconda3\python.exe" set "PY_CMD=D:\ProgramData\anaconda3\python.exe"

if not defined PY_CMD (
  for /f "delims=" %%p in ('where python 2^>nul') do (
    echo %%p | findstr /i "WindowsApps" >nul
    if errorlevel 1 (
      set "PY_CMD=%%p"
      goto :found_py
    )
  )
)

:found_py
if not defined PY_CMD (
  echo [提示] 未检测到可用的 Python 运行环境，请安装 Python 3 后重试，或使用任意静态服务器打开本目录。
  pause
  exit /b 1
)

echo ==================================================
echo   3D 交互式粒子圣诞树 - 本地服务已启动
echo   访问地址: http://127.0.0.1:8765
echo   关闭此窗口即可停止服务
echo ==================================================

start "" "http://127.0.0.1:8765"
"%PY_CMD%" -m http.server 8765 --bind 127.0.0.1
