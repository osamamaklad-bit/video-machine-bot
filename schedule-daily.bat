@echo off
REM Double-click once to schedule the daily PetFriend video (default 09:00).
REM To use another time: schedule-daily.bat 08:30
set T=%1
if "%T%"=="" set T=09:00
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\schedule-windows.ps1" -Time %T%
pause
