@echo off
cd /d "%~dp0"
title PodStudio - Install
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
echo.
pause
