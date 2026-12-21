@echo off
cd /d "%~dp0"
if not exist dist\index.html (
  echo Build the app first with npm ci and npm run build.
  pause
  exit /b 1
)
node tools\server.js
if errorlevel 1 pause