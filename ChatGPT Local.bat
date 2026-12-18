@echo off
title ChatGPT Local
cd /d "%~dp0"
rem Starts the view-only portal and opens it in your default browser.
rem Keep the window open while using the portal; close it (or use "Stop portal" in the sidebar) to stop.
where python >nul 2>nul
if %errorlevel%==0 (
  python "portal\server.py" --open
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    py -3 "portal\server.py" --open
  ) else (
    echo Python 3 is required. Install it from https://www.python.org/downloads/
  )
)
if errorlevel 1 pause
