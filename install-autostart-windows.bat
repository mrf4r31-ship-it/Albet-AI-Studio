@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title Pengelola Auto-Start 24 Jam - Albet AI Studio

cd /d "%~dp0"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "VBS_PATH=%STARTUP_DIR%\AlbetAIStudio-Mesin24Jam.vbs"
set "BAT_PATH=%~dp0start-mesin-24jam.bat"
set "LOG_FILE=%~dp0workspace\autopilot_24h.log"

:MENU
cls
echo ============================================================================
echo   ALBET AI STUDIO - PENGELOLA AUTO-START MESIN 24 JAM (WINDOWS)
echo ============================================================================
if exist "%VBS_PATH%" (
    echo   Status Auto-Start Windows : [AKTIF - Jalan otomatis tiap PC menyala]
) else (
    echo   Status Auto-Start Windows : [BELUM DIPASANG]
)
if exist "%~dp0workspace\autopilot_24h.pid" (
    set /p CUR_PID=<"%~dp0workspace\autopilot_24h.pid"
    echo   Status Mesin Saat Ini     : [TERCATAT PID !CUR_PID!]
) else (
    echo   Status Mesin Saat Ini     : [TIDAK BERJALAN]
)
echo ============================================================================
echo.
echo   [1] Pasang Auto-Start Windows + Jalankan Mesin 24 Jam Sekarang (Background)
echo   [2] Jalankan Mesin 24 Jam Sekarang di Jendela Terlihat (Pantau Langsung)
echo   [3] Hentikan Mesin 24 Jam
echo   [4] Hapus Auto-Start Windows
echo   [5] Lihat 30 Baris Log Terbaru (workspace\autopilot_24h.log)
echo   [0] Keluar
echo.
set /p PILIH="Pilih menu (0-5): "

if "%PILIH%"=="1" goto :INSTALL_AND_RUN
if "%PILIH%"=="2" goto :RUN_VISIBLE
if "%PILIH%"=="3" goto :STOP_NOW
if "%PILIH%"=="4" goto :UNINSTALL
if "%PILIH%"=="5" goto :SHOW_LOG
if "%PILIH%"=="0" exit /b 0
goto :MENU

:INSTALL_AND_RUN
echo.
echo Memasang auto-start di folder Windows Startup (tanpa perlu hak Admin)...
(
    echo Set WshShell = CreateObject("WScript.Shell"^)
    echo WshShell.Run """%BAT_PATH%"" --background", 0, False
) > "%VBS_PATH%"
echo [OK] Auto-start berhasil dipasang di:
echo      %VBS_PATH%
echo.
echo Menjalankan mesin 24 jam di background sekarang...
wscript.exe "%VBS_PATH%"
timeout /t 2 /nobreak >nul
echo [OK] Mesin 24 jam sekarang aktif berjalan otomatis!
echo      Pantau log di: workspace\autopilot_24h.log
pause
goto :MENU

:RUN_VISIBLE
start "Albet AI Studio - Mesin 24 Jam" "%BAT_PATH%"
goto :MENU

:STOP_NOW
call "%~dp0stop-mesin-24jam.bat" --quiet
pause
goto :MENU

:UNINSTALL
if exist "%VBS_PATH%" (
    del /f /q "%VBS_PATH%"
    echo [OK] Auto-start Windows berhasil dihapus.
) else (
    echo [INFO] Auto-start memang belum terpasang.
)
pause
goto :MENU

:SHOW_LOG
echo.
if exist "%LOG_FILE%" (
    powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 30 -Encoding UTF8"
) else (
    echo [INFO] Belum ada berkas log (workspace\autopilot_24h.log).
)
echo.
pause
goto :MENU
