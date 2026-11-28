@echo off
setlocal
cd /d "%~dp0"
if exist "..\.git" if exist "..\tools\release.cjs" goto :versioned
if not defined DESK_PRIVATE if exist "C:\workspace\IndianMarketDesk-private\settings.json" set "DESK_PRIVATE=C:\workspace\IndianMarketDesk-private"
if exist ".venv\Scripts\python.exe" set "DESK_PYTHON=%CD%\.venv\Scripts\python.exe"
node start.cjs --offline --open
if errorlevel 1 pause

exit /b %errorlevel%
:versioned
node "..\tools\release.cjs" 
if errorlevel 1 pause
exit /b %errorlevel%
