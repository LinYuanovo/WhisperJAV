@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
title WhisperJAV Aura
echo 正在准备浮光安装，请先关闭 WhisperJAV 和正在处理的任务。
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "aura_exit=%errorlevel%"
echo.
pause
exit /b %aura_exit%
