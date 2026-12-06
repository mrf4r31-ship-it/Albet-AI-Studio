@echo off
setlocal
chcp 65001 >nul
title Hentikan Mesin Konten 24 Jam - Albet AI Studio

cd /d "%~dp0"
set "PID_FILE=%~dp0workspace\autopilot_24h.pid"
set "STOP_FLAG=%~dp0workspace\autopilot_24h.stop"

if not exist "%~dp0workspace" mkdir "%~dp0workspace"
echo stop > "%STOP_FLAG%"

echo Menghentikan mesin Albet AI Studio 24 Jam...

if exist "%PID_FILE%" (
    set /p TARGET_PID=<"%PID_FILE%"
    if defined TARGET_PID (
        echo Menghentikan proses utama PID %TARGET_PID%...
        taskkill /PID %TARGET_PID% /T /F >nul 2>&1
    )
    del /f /q "%PID_FILE%" >nul 2>&1
)

:: Cadangan: pastikan tidak ada proses backend.autopilot_daemon atau watchdog start-mesin-24jam yang tersisa
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*backend.autopilot_daemon*' -or $_.CommandLine -like '*start-mesin-24jam.bat*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

echo.
echo [OK] Mesin Albet AI Studio 24 Jam berhasil dihentikan.
if /i not "%~1"=="--quiet" pause
exit /b 0
