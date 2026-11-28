@echo off
cd /d "%~dp0"
python -c "import requests, bs4" >nul 2>&1
if errorlevel 1 (
  echo Installing the two data-service dependencies from PyPI...
  python -m pip install -r requirements.txt
  if errorlevel 1 (
    echo Setup failed. Check Python and internet access.
    pause
    exit /b 1
  )
)
python server.py --open
if errorlevel 1 pause
