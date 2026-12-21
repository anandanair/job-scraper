#!/usr/bin/env bash

# Shortlisted Daily Launcher for macOS and Linux
set -e

GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [ ! -f "web/package.json" ]; then
    if [ -f "shortlisted/web/package.json" ]; then
        cd shortlisted
    elif [ -f "job-scraper/web/package.json" ]; then
        cd job-scraper
    else
        echo -e "${RED}[ERROR] Shortlisted directory not found!${NC}"
        echo "Please run ./install.sh first to set up the project."
        exit 1
    fi
fi

REPO_ROOT="$(pwd)"

echo -e "${BLUE}============================================================${NC}"
echo -e "${BLUE}      Shortlisted: your AI job search agent          ${NC}"
echo -e "${BLUE}============================================================${NC}"
echo ""

if ! command -v node &> /dev/null; then
    echo -e "${RED}[ERROR] Node.js is not installed or not in PATH!${NC}"
    echo "Please install Node.js LTS from: https://nodejs.org"
    exit 1
fi

# 1. Reuse already-running Shortlisted server if port 3000 is healthy
if [ -f "scripts/launch-helper.mjs" ] && node scripts/launch-helper.mjs --check-running --port 3000 >/dev/null 2>&1; then
    echo -e "${GREEN}[*] Shortlisted is already running on http://localhost:3000.${NC}"
    echo -e "${BLUE}[*] Opening Shortlisted in your browser...${NC}"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        open "http://localhost:3000" || true
    elif command -v xdg-open &> /dev/null; then
        xdg-open "http://localhost:3000" || true
    fi
    exit 0
fi

# 2. Ensure dependencies & production build are ready (auto-heals upgrades from older versions)
RUN_SCRIPT="start"
if [ -f "scripts/launch-helper.mjs" ]; then
    RUN_SCRIPT=$(node scripts/launch-helper.mjs --ensure-build --repo-root "$REPO_ROOT" | tail -n 1 | tr -d '[:space:]')
elif [ ! -f "web/.next/BUILD_ID" ]; then
    RUN_SCRIPT="dev"
fi
if [ "$RUN_SCRIPT" != "start" ] && [ "$RUN_SCRIPT" != "dev" ]; then
    if [ -f "web/.next/BUILD_ID" ]; then
        RUN_SCRIPT="start"
    else
        RUN_SCRIPT="dev"
    fi
fi

echo ""
echo -e "${BLUE}[*] Starting Shortlisted server ($RUN_SCRIPT) on http://localhost:3000...${NC}"
echo -e "    (Updates are managed safely inside the Shortlisted web app)."
echo -e "    Press Ctrl+C in this terminal to stop the server."
echo ""

# 3. Poll /api/system/health and open browser once ready
if [ -f "scripts/launch-helper.mjs" ]; then
    node scripts/launch-helper.mjs --wait-open "http://localhost:3000" --port 3000 &
else
    (
        sleep 3
        if [[ "$OSTYPE" == "darwin"* ]]; then
            open "http://localhost:3000" || true
        elif command -v xdg-open &> /dev/null; then
            xdg-open "http://localhost:3000" || true
        fi
    ) &
fi

cd "$REPO_ROOT/web"
npm run "$RUN_SCRIPT"
