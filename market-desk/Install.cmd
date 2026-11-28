@echo off
setlocal
set "POWERSHELL_TELEMETRY_OPTOUT=1"
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
cd /d "%~dp0"
if exist "..\.git" if exist "..\tools\release.cjs" goto :versioned
where node >nul 2>nul
if errorlevel 1 goto :prereq
where python >nul 2>nul
if errorlevel 1 goto :prereq
node -e "if(+process.versions.node.split('.')[0]<22)process.exit(1)"
if errorlevel 1 goto :prereq
call npm.cmd install --no-fund --no-audit --fetch-retries=1 --fetch-timeout=30000
if errorlevel 1 goto :failed
python -m venv .venv
if errorlevel 1 goto :failed
".venv\Scripts\python.exe" -m pip install -r "..\stock-research\requirements.txt"
if errorlevel 1 goto :failed
".venv\Scripts\python.exe" build-runtime.py
if errorlevel 1 goto :failed
where docker >nul 2>nul
if errorlevel 1 goto :prereq
call Start-MongoDB.cmd
exit /b %errorlevel%
:prereq
echo This setup requires Node.js 22.13 or newer, Python 3.10 or newer, and running Docker Desktop for MongoDB.
pause
exit /b 1
:failed
echo Dependency installation did not finish. Check access to npm and PyPI before retrying Install.cmd.
pause
exit /b 1

exit /b %errorlevel%
:versioned
node "..\tools\release.cjs" --mongo
if errorlevel 1 pause
exit /b %errorlevel%
