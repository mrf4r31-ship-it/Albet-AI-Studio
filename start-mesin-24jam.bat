@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title Albet AI Studio - Mesin Konten 24 Jam (Ghibli + Maskot)

:: Pastikan bekerja di folder root proyek walau dipanggil dari Windows Startup
cd /d "%~dp0"

set "PYTHONUTF8=1"
set "PYTHONUNBUFFERED=1"
set "LOG_DIR=%~dp0workspace"
set "LOG_FILE=%LOG_DIR%\autopilot_24h.log"
set "STOP_FLAG=%LOG_DIR%\autopilot_24h.stop"

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
if exist "%STOP_FLAG%" del /f /q "%STOP_FLAG%" >nul 2>&1

:: Pilih Python lokal (.venv jika ada, jika tidak pakai python sistem)
set "PY_BIN=python"
if exist "%~dp0.venv\Scripts\python.exe" set "PY_BIN=%~dp0.venv\Scripts\python.exe"
if exist "%~dp0venv\Scripts\python.exe" set "PY_BIN=%~dp0venv\Scripts\python.exe"

where "%PY_BIN%" >nul 2>&1
if errorlevel 1 (
    if not exist "%PY_BIN%" (
        echo [ERROR] Python tidak ditemukan di PATH. Pasang Python 3.10+ terlebih dahulu. >> "%LOG_FILE%"
        if /i not "%~1"=="--background" (
            echo [ERROR] Python tidak ditemukan di PATH.
            pause
        )
        exit /b 1
    )
)

if /i "%~1"=="--background" (
    goto :WATCHDOG_BG
)

echo ============================================================================
echo   ALBET AI STUDIO - MESIN KONTEN OTOMATIS 24 JAM
echo   Gaya: Studio Ghibli Hangat + Maskot Chibi + Auto-Upload YouTube
echo   Log : workspace\autopilot_24h.log
echo   Tips: Tekan CTRL+C atau jalankan stop-mesin-24jam.bat untuk berhenti.
echo ============================================================================
echo.

:WATCHDOG_FG
if exist "%STOP_FLAG%" (
    del /f /q "%STOP_FLAG%" >nul 2>&1
    echo [%date% %time%] Dihentikan melalui stop-mesin-24jam.bat.
    exit /b 0
)
echo [%date% %time%] Menjalankan Albet AI Studio 24/7 Daemon... >> "%LOG_FILE%"
"%PY_BIN%" -u -m backend.autopilot_daemon --daemon
set "EXIT_CODE=%errorlevel%"
if exist "%STOP_FLAG%" (
    del /f /q "%STOP_FLAG%" >nul 2>&1
    echo [%date% %time%] Daemon berhenti dengan aman.
    exit /b 0
)
if "%EXIT_CODE%"=="0" (
    echo [%date% %time%] Daemon keluar normal (kode 0).
    pause
    exit /b 0
)
echo [%date% %time%] [AUTO-RESTART] Daemon keluar dengan kode %EXIT_CODE%. Memulai ulang dalam 15 detik...
echo [%date% %time%] [AUTO-RESTART] Kode %EXIT_CODE%, restart dalam 15 detik... >> "%LOG_FILE%"
timeout /t 15 /nobreak >nul
goto :WATCHDOG_FG

:WATCHDOG_BG
if exist "%STOP_FLAG%" (
    del /f /q "%STOP_FLAG%" >nul 2>&1
    exit /b 0
)
echo [%date% %time%] [BG] Menjalankan Albet AI Studio 24/7 Daemon (Background)... >> "%LOG_FILE%"
"%PY_BIN%" -u -m backend.autopilot_daemon --daemon >> "%LOG_FILE%" 2>&1
set "EXIT_CODE=%errorlevel%"
if exist "%STOP_FLAG%" (
    del /f /q "%STOP_FLAG%" >nul 2>&1
    exit /b 0
)
if "%EXIT_CODE%"=="0" exit /b 0
echo [%date% %time%] [BG AUTO-RESTART] Kode %EXIT_CODE%, restart dalam 20 detik... >> "%LOG_FILE%"
timeout /t 20 /nobreak >nul
goto :WATCHDOG_BG
