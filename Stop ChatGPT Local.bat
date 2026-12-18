@echo off
title Stop ChatGPT Local
cd /d "%~dp0"
rem Stops the ChatGPT Local portal if it is running.
where python >nul 2>nul
if %errorlevel%==0 (
  python "portal\server.py" --stop
) else (
  py -3 "portal\server.py" --stop
)
timeout /t 3 >nul
