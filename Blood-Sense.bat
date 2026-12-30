@echo off
setlocal EnableExtensions DisableDelayedExpansion
title BloodFoundry  /  BloodSense 0.1.0
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org/ and reopen BloodSense.
  pause
  exit /b 1
)
node.exe "%~dp0scripts\menu.mjs"
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
