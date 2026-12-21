@echo off
setlocal enabledelayedexpansion

title Shortlisted Updater

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if not exist "web\package.json" (
    if exist "shortlisted\web\package.json" (
        cd /d "%SCRIPT_DIR%shortlisted"
    ) else if exist "job-scraper\web\package.json" (
        cd /d "%SCRIPT_DIR%job-scraper"
    ) else (
        echo [ERROR] Shortlisted directory not found!
        pause
        exit /b 1
    )
)

set "REPO_ROOT=%CD%"

echo ============================================================
echo      Shortlisted: your AI job search agent
echo                     System Updater
echo ============================================================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is required to update Shortlisted.
    echo Please install Node.js LTS from: https://nodejs.org
    pause
    exit /b 1
)

if exist "scripts\updater.mjs" (
    set "TEMP_UPDATER=%TEMP%\shortlisted-updater-cli.mjs"
    copy /Y "scripts\updater.mjs" "!TEMP_UPDATER!" >nul
    node "!TEMP_UPDATER!" --repo-root "%REPO_ROOT%" --cleanup-self %*
    set "EXIT_CODE=!errorlevel!"
    rem The updater prints the steps and the result (and rolls back on failure).
    pause
    exit /b !EXIT_CODE!
)

echo [ERROR] scripts\updater.mjs is missing. Re-run install.bat to repair your installation.
pause
exit /b 1
