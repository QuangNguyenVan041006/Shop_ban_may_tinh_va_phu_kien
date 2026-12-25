@echo off
setlocal
title PC Shop - Frontend va Backend
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1"
set "websiteExitCode=%errorlevel%"
if not "%websiteExitCode%"=="0" pause
exit /b %websiteExitCode%
