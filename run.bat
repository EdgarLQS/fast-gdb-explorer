@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1" "%~1"
if errorlevel 1 (
  echo Launch failed. Please check the message above.
  if not defined CI pause
  exit /b 1
)
