@echo off
title DynamicLock PC
cd /d "%~dp0"
echo ====================================================
echo   Starting DynamicLock (Ultra-Lightweight Mode)
echo   Memory usage: ~40MB (No Electron RAM hogging)
echo ====================================================
echo.
node src/main/standalone.js
pause
