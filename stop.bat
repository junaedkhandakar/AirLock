@echo off
title Stop DynamicLock
powershell -Command "Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*standalone.js*' -or $_.CommandLine -like '*dynamic-lock*' } | Stop-Process -Force"
echo DynamicLock stopped.
pause
