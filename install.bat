@echo off
setlocal enabledelayedexpansion

title Shortlisted Installer

cd /d "%~dp0"

echo ============================================================
echo     Shortlisted: your AI job search agent
echo                   One-Click Local Installer
echo ============================================================
echo.

:: 1. Check Node.js Prerequisite
echo [*] Checking Node.js prerequisite...
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [NOTICE] Node.js is not installed or not found in your PATH.
    where winget >nul 2>&1
    if %errorlevel% equ 0 (
        echo.
        set /p INSTALL_NODE="Would you like to install Node.js LTS automatically via winget? (Y/N): "
        if /i "!INSTALL_NODE!"=="Y" (
            echo [*] Installing Node.js LTS...
            winget install OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
            echo [*] Please close this window and run install.bat again to continue with the updated PATH.
            pause
            exit /b 0
        )
    )
    echo.
    echo [ERROR] Node.js is required to run Shortlisted.
    echo Please download and install Node.js LTS from: https://nodejs.org
    echo After installation completes, re-run this script.
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VERSION=%%v
echo     Found Node.js %NODE_VERSION%
echo.

:: 2. Determine standardized installation directory (%USERPROFILE%\Shortlisted)
set "TARGET_DIR=%USERPROFILE%\Shortlisted"
:: Installs from before the rename to Shortlisted live in %USERPROFILE%\JobTrack: update them in place.
if not exist "%TARGET_DIR%\web\package.json" if exist "%USERPROFILE%\JobTrack\web\package.json" set "TARGET_DIR=%USERPROFILE%\JobTrack"
set "IS_DOWNLOADS=0"
echo "%CD%" | findstr /i "\\Downloads\\" >nul && set "IS_DOWNLOADS=1"
echo "%CD%" | findstr /i "\\Downloads" >nul && (
    if /i "%CD%"=="%USERPROFILE%\Downloads" set "IS_DOWNLOADS=1"
)

if exist "web\package.json" if "%IS_DOWNLOADS%"=="0" (
    set "TARGET_DIR=%CD%"
    goto :HAVE_FILES
)

if exist "%TARGET_DIR%\web\package.json" (
    echo [*] Using existing install directory: %TARGET_DIR%
    cd /d "%TARGET_DIR%"
    goto :HAVE_FILES
)

if exist "web\package.json" if "%IS_DOWNLOADS%"=="1" (
    echo [*] Moving fresh install out of Downloads into %TARGET_DIR%...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "New-Item -ItemType Directory -Path '%TARGET_DIR%' -Force | Out-Null; Get-ChildItem -Path '%CD%' -Force | Where-Object { $_.Name -notin @('node_modules','.next') } | ForEach-Object { Copy-Item -Path $_.FullName -Destination '%TARGET_DIR%' -Recurse -Force }; Get-ChildItem -Path '%TARGET_DIR%' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue"
    cd /d "%TARGET_DIR%"
    goto :HAVE_FILES
)

if exist "shortlisted\web\package.json" if "%IS_DOWNLOADS%"=="0" (
    cd /d "%~dp0shortlisted"
    set "TARGET_DIR=%CD%"
    goto :HAVE_FILES
)

if exist "job-scraper\web\package.json" if "%IS_DOWNLOADS%"=="0" (
    cd /d "%~dp0job-scraper"
    set "TARGET_DIR=%CD%"
    goto :HAVE_FILES
)

echo [*] Installing Shortlisted into %TARGET_DIR%...
where git >nul 2>&1
if %errorlevel% equ 0 (
    echo [*] Cloning via Git...
    git clone https://github.com/anandanair/shortlisted.git "%TARGET_DIR%"
) else (
    echo [*] Git not found. Downloading repository archive via PowerShell...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Write-Host 'Downloading repository...'; Invoke-WebRequest -Uri 'https://github.com/anandanair/shortlisted/archive/refs/heads/main.zip' -OutFile '%TEMP%\shortlisted.zip'; Unblock-File -Path '%TEMP%\shortlisted.zip' -ErrorAction SilentlyContinue; Expand-Archive -Path '%TEMP%\shortlisted.zip' -DestinationPath '%TEMP%\sl_extract' -Force; New-Item -ItemType Directory -Path (Split-Path '%TARGET_DIR%' -Parent) -Force | Out-Null; $src = Get-ChildItem -Path '%TEMP%\sl_extract' -Directory | Select-Object -First 1; Move-Item -Path $src.FullName -Destination '%TARGET_DIR%' -Force; Get-ChildItem -Path '%TARGET_DIR%' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue; Remove-Item -Path '%TEMP%\shortlisted.zip', '%TEMP%\sl_extract' -Recurse -Force"
)

if not exist "%TARGET_DIR%\web\package.json" (
    echo [ERROR] Failed to obtain project files. Ensure an internet connection is available.
    pause
    exit /b 1
)
cd /d "%TARGET_DIR%"

:HAVE_FILES
:: 3. Install dependencies & build production bundle
echo.
echo [*] Step 1/3: Installing dependencies ^& building production app...
set "RUN_SCRIPT=start"
if exist "scripts\launch-helper.mjs" (
    for /f "usebackq delims=" %%m in (`node "scripts\launch-helper.mjs" --ensure-build --repo-root "%TARGET_DIR%"`) do set "RUN_SCRIPT=%%m"
) else (
    call npm --prefix web install
    call npm --prefix web run build
)
if /i not "%RUN_SCRIPT%"=="start" if /i not "%RUN_SCRIPT%"=="dev" (
    if exist "web\.next\BUILD_ID" (
        set "RUN_SCRIPT=start"
    ) else (
        set "RUN_SCRIPT=dev"
    )
)

:: 4. Create Desktop Shortcut for daily usage
echo.
echo [*] Step 2/3: Creating Desktop Shortcut...
:: Ask Windows for the real Desktop folder (OneDrive can redirect it away from %USERPROFILE%\Desktop)
set "DESKTOP_DIR="
for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"`) do set "DESKTOP_DIR=%%D"
if not defined DESKTOP_DIR set "DESKTOP_DIR=%USERPROFILE%\Desktop"
if exist "%DESKTOP_DIR%" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%DESKTOP_DIR%\Shortlisted.lnk'); $s.TargetPath = '%TARGET_DIR%\start.bat'; $s.WorkingDirectory = '%TARGET_DIR%'; $s.Description = 'Launch Shortlisted, your AI job search agent'; if (Test-Path '%TARGET_DIR%\assets\shortlisted.ico') { $s.IconLocation = '%TARGET_DIR%\assets\shortlisted.ico,0' }; $s.Save(); Remove-Item -Path '%DESKTOP_DIR%\JobTrack.lnk' -Force -ErrorAction SilentlyContinue" >nul 2>&1
    if exist "%DESKTOP_DIR%\Shortlisted.lnk" (
        echo     Created 'Shortlisted' shortcut on your Desktop!
    )
)

:: 5. Launch web server and browser
echo.
echo ============================================================
echo  [SUCCESS] Shortlisted installation is complete!
echo  Installed to: %TARGET_DIR%
echo  Desktop shortcut created: Shortlisted
echo ============================================================
echo.
echo [*] Starting Shortlisted (%RUN_SCRIPT%) on http://localhost:3000...
echo [*] Waiting for server readiness before opening http://localhost:3000/setup...
echo [*] Keep this window open while using Shortlisted (Press Ctrl+C to stop).
echo.

title Shortlisted Server (Press Ctrl+C to stop)

if exist "scripts\launch-helper.mjs" (
    start /b "" node "scripts\launch-helper.mjs" --wait-open "http://localhost:3000/setup" --port 3000
) else (
    start /b cmd /c "ping -n 5 127.0.0.1 >nul && start http://localhost:3000/setup"
)

cd /d "%TARGET_DIR%\web"
call npm run %RUN_SCRIPT%
