@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
title WhisperJAV Aura
echo 正在准备浮光安装。如有运行中的程序或任务，安装器会询问是否帮你关闭。
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "aura_exit=%errorlevel%"
echo.
pause
exit /b %aura_exit%
