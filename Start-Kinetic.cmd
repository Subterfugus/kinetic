@echo off
rem Double-click to start Kinetic: runs the local server and opens the app in the default browser.
rem If Kinetic is already running, this only opens the browser. Set PORT before running to use another port.
setlocal
title Kinetic
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Kinetic needs Node.js for this local launcher. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
node server.mjs --open
echo.
pause
