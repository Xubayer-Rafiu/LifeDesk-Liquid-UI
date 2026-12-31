@echo off
setlocal
cd /d "%~dp0"
title LifeDesk 1.0 - Windows Desktop Builder

echo ==========================================
echo   LifeDesk 1.0 - Windows Desktop Builder
echo ==========================================
echo.
where node >nul 2>nul
if errorlevel 1 (echo ERROR: Node.js was not found. Install Node.js LTS first.& pause& exit /b 1)
where npm >nul 2>nul
if errorlevel 1 (echo ERROR: npm was not found.& pause& exit /b 1)
echo Node.js version:
node --version
echo.
echo Installing dependencies...
call npm install --no-audit --no-fund
if errorlevel 1 goto failed
echo.
echo Building LifeDesk for Windows 10/11 x64 (installer + portable)...
call npm run build:desktop
if errorlevel 1 goto failed
echo.
echo SUCCESS: Check the release folder for both LifeDesk-Setup and LifeDesk-Portable.
if exist "release" explorer "release"
pause
exit /b 0
:failed
echo.
echo BUILD FAILED. Keep the existing working release and send the complete error output.
pause
exit /b 1
