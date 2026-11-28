@echo off
setlocal
cd /d "%~dp0"
node tools\release.cjs %*
if errorlevel 1 pause
