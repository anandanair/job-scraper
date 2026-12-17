# JobTrack One-Line Installer for Windows (PowerShell)
# Usage: irm https://raw.githubusercontent.com/anandanair/job-scraper/main/install.ps1 | iex

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "    JobTrack: Autonomous Job Scraper & AI Resume Studio    " -ForegroundColor Cyan
Write-Host "                  One-Click Quick Installer                  " -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Prerequisite: Check Node.js
Write-Host "[*] Checking Node.js prerequisite..." -ForegroundColor Yellow
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue

if (-not $nodeCmd) {
    Write-Host "[!] Node.js was not detected on your system." -ForegroundColor Yellow
    $wingetCmd = Get-Command winget -ErrorAction SilentlyContinue

    if ($wingetCmd) {
        $installChoice = Read-Host "Would you like to install Node.js LTS automatically via winget? (Y/n)"
        if ($installChoice -eq "" -or $installChoice -match "^[yY]") {
            Write-Host "[*] Installing Node.js LTS via winget..." -ForegroundColor Cyan
            & winget install OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
            $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
        }
    }

    if (-not $nodeCmd) {
        Write-Host ""
        Write-Host "[ERROR] Node.js is required to run JobTrack." -ForegroundColor Red
        Write-Host "Please download and install Node.js 20+ LTS from https://nodejs.org" -ForegroundColor White
        Write-Host "Then rerun this command."
        return
    }
}

$nodeVersion = (& node -v)
Write-Host "    Found Node.js $nodeVersion" -ForegroundColor Green
Write-Host ""

# 2. Determine standardized Installation Directory (%USERPROFILE%\JobTrack)
$cwd = (Get-Location).Path
$inDownloads = $cwd -match "[\\/]Downloads([\\/]|$)"
$defaultDir = Join-Path $HOME "JobTrack"
$targetDir = ""

if ((Test-Path "web\package.json") -and (-not $inDownloads)) {
    $targetDir = $cwd
} elseif (Test-Path "$defaultDir\web\package.json") {
    $targetDir = $defaultDir
    Write-Host "[*] Existing JobTrack installation detected at $targetDir" -ForegroundColor Cyan
} else {
    $targetDir = $defaultDir
    Write-Host "[*] Installing JobTrack into $targetDir..." -ForegroundColor Yellow

    if (Test-Path "web\package.json") {
        # Running from a Downloads ZIP extraction -> copy cleanly into ~\JobTrack
        New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
        Get-ChildItem -Path $cwd -Force | Where-Object { $_.Name -notin @("node_modules", ".next") } | ForEach-Object {
            Copy-Item -Path $_.FullName -Destination $targetDir -Recurse -Force
        }
        Get-ChildItem -Path $targetDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
    } else {
        $gitCmd = Get-Command git -ErrorAction SilentlyContinue
        if ($gitCmd) {
            Write-Host "    Cloning repository with Git..." -ForegroundColor Cyan
            & git clone https://github.com/anandanair/job-scraper.git "$targetDir"
        } else {
            Write-Host "    Git not found. Downloading repository archive..." -ForegroundColor Cyan
            $zipPath = "$env:TEMP\jobtrack-source.zip"
            $tempExtract = "$env:TEMP\jobtrack-extract"
            Remove-Item -Path $zipPath, $tempExtract -Recurse -Force -ErrorAction SilentlyContinue

            Invoke-WebRequest -Uri "https://github.com/anandanair/job-scraper/archive/refs/heads/main.zip" -OutFile $zipPath
            Unblock-File -Path $zipPath -ErrorAction SilentlyContinue
            Expand-Archive -Path $zipPath -DestinationPath $tempExtract -Force

            if (Test-Path "$tempExtract\job-scraper-main") {
                New-Item -ItemType Directory -Path (Split-Path $targetDir -Parent) -Force -ErrorAction SilentlyContinue | Out-Null
                Move-Item -Path "$tempExtract\job-scraper-main" -Destination "$targetDir" -Force
                Get-ChildItem -Path $targetDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
            }

            Remove-Item -Path $zipPath, $tempExtract -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

if (-not (Test-Path "$targetDir\web\package.json")) {
    Write-Host "[ERROR] Failed to locate or download JobTrack project files." -ForegroundColor Red
    return
}

# 3. Install NPM Dependencies & Build Production Bundle
Write-Host ""
Write-Host "[*] Step 1/3: Installing dependencies & preparing production bundle..." -ForegroundColor Yellow
$webDir = Join-Path $targetDir "web"
$runScript = "start"
$helperPath = Join-Path $targetDir "scripts\launch-helper.mjs"
if (Test-Path $helperPath) {
    $rawMode = (& node $helperPath --ensure-build --repo-root $targetDir) | Out-String
    $lastToken = ($rawMode -split "\r?\n" | Where-Object { $_.Trim() -ne "" } | Select-Object -Last 1)
    if ($lastToken) { $lastToken = $lastToken.Trim() }
    if ($lastToken -in @("start", "dev")) {
        $runScript = $lastToken
    } elseif (Test-Path "$webDir\.next\BUILD_ID") {
        $runScript = "start"
    } else {
        $runScript = "dev"
    }
} else {
    Push-Location $webDir
    try {
        cmd.exe /c "npm install && npm run build"
        if (-not (Test-Path "$webDir\.next\BUILD_ID")) { $runScript = "dev" }
    } finally {
        Pop-Location
    }
}

# 4. Create Desktop Shortcut
Write-Host ""
Write-Host "[*] Step 2/3: Creating Desktop Shortcut..." -ForegroundColor Yellow
try {
    $desktopPath = [Environment]::GetFolderPath("Desktop")
    if (Test-Path $desktopPath) {
        $wsShell = New-Object -ComObject WScript.Shell
        $shortcut = $wsShell.CreateShortcut("$desktopPath\JobTrack.lnk")
        $shortcut.TargetPath = "$targetDir\start.bat"
        $shortcut.WorkingDirectory = $targetDir
        $shortcut.Description = "Launch JobTrack Job Scraper & AI Studio"
        $iconPath = Join-Path $targetDir "assets\jobtrack.ico"
        if (Test-Path $iconPath) { $shortcut.IconLocation = "$iconPath,0" }
        $shortcut.Save()
        Write-Host "    Created 'JobTrack' shortcut on your Desktop!" -ForegroundColor Green
    }
} catch {
    Write-Host "    Notice: Could not automatically create Desktop shortcut." -ForegroundColor Gray
}

# 5. Start Server & Open Setup Wizard
Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " [SUCCESS] JobTrack installation is complete!" -ForegroundColor Green
Write-Host " Installed to: $targetDir" -ForegroundColor White
Write-Host " A 'JobTrack' shortcut has been added to your Desktop." -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""
Write-Host "[*] Starting JobTrack ($runScript) on http://localhost:3000..." -ForegroundColor Yellow
Write-Host "    Waiting for server readiness before opening http://localhost:3000/setup..." -ForegroundColor Cyan
Write-Host "    Keep this window open while using JobTrack (Press Ctrl+C to stop)." -ForegroundColor Gray
Write-Host "------------------------------------------------------------" -ForegroundColor Gray
Write-Host ""

if (Test-Path $helperPath) {
    Start-Process -FilePath "node" -ArgumentList @("`"$helperPath`"", "--wait-open", "http://localhost:3000/setup", "--port", "3000") -WindowStyle Hidden
} else {
    Start-Process "http://localhost:3000/setup"
}

Push-Location $webDir
try {
    $host.UI.RawUI.WindowTitle = "JobTrack Server (Ctrl+C to stop)"
    cmd.exe /c "npm run $runScript"
} finally {
    Pop-Location
}
