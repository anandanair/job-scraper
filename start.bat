@echo off
setlocal enabledelayedexpansion

title Shortlisted (Press Ctrl+C to Stop)

:: Resolve directory containing this script
set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"
cd /d "%SCRIPT_DIR%"

if not exist "web\package.json" (
    if exist "shortlisted\web\package.json" (
        set "SCRIPT_DIR=%SCRIPT_DIR%\shortlisted"
        cd /d "!SCRIPT_DIR!"
    ) else if exist "job-scraper\web\package.json" (
        set "SCRIPT_DIR=%SCRIPT_DIR%\job-scraper"
        cd /d "!SCRIPT_DIR!"
    ) else (
        echo [ERROR] Shortlisted files not found!
        echo Please run install.bat first to set up the project.
        pause
        exit /b 1
    )
)

echo ============================================================
echo       Shortlisted: your AI job search agent
echo ============================================================
echo.

:: 1. Check Node.js prerequisite
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in your PATH!
    echo Please install Node.js LTS from: https://nodejs.org
    pause
    exit /b 1
)

:: 2. Reuse already-running server if port 3000 is already healthy
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/system/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %errorlevel% equ 0 (
    echo [*] Shortlisted is already running on http://localhost:3000.
    echo [*] Opening Shortlisted in your browser...
    start "" "http://localhost:3000"
    exit /b 0
)

:: 3. Ensure dependencies & production build are up to date for this local version
if exist "scripts\updater.mjs" (
    node "scripts\updater.mjs" --build-only --repo-root "%SCRIPT_DIR%"
    if %errorlevel% neq 0 (
        echo [WARNING] Build check failed. Falling back to development server.
    )
)

set "RUN_SCRIPT=start"
if not exist "web\.next\BUILD_ID" set "RUN_SCRIPT=dev"

echo.
echo [*] Starting Shortlisted server on http://localhost:3000 (%RUN_SCRIPT%)...
echo [*] Opening http://localhost:3000 once ready...
echo [*] Keep this window open while using Shortlisted. (Press Ctrl+C to stop)
echo ------------------------------------------------------------
echo.

:: Poll health endpoint before opening browser so users never see connection refused
start /b powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$deadline = (Get-Date).AddSeconds(45); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/system/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { Start-Process 'http://localhost:3000'; exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; Start-Process 'http://localhost:3000'"

cd /d "%SCRIPT_DIR%\web"
call npm run %RUN_SCRIPT%

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] The Shortlisted server stopped with an error code: %errorlevel%
    pause
)
