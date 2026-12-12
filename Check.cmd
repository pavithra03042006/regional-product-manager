@echo off
call "%~dp0Start.cmd" --check-local
if errorlevel 1 exit /b 1
pause
