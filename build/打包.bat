@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo  SuperEdge Pro - bundler
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 goto nonode

node bundle.mjs
if errorlevel 1 goto failed

echo.
echo [OK] _worker.js is ready. Copy it to Cloudflare Workers.
echo.
pause
exit /b 0

:nonode
echo [ERROR] Node.js not found in PATH.
echo Install Node.js 20 or newer, then run this file again.
echo.
pause
exit /b 1

:failed
echo.
echo [FAILED] Bundle failed. Read the message above, fix src/ and retry.
echo.
pause
exit /b 1
