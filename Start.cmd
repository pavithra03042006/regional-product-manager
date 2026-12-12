@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/ and open this file again.
  pause
  exit /b 1
)
node scripts\dev.js %*
if errorlevel 1 (
  pause
  exit /b 1
)
