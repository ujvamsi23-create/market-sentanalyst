@echo off
setlocal
set "POWERSHELL_TELEMETRY_OPTOUT=1"
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
cd /d "%~dp0"
node tools\release.cjs %*
if errorlevel 1 pause
