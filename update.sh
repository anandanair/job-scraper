#!/usr/bin/env bash

# Shortlisted System Updater for macOS and Linux
set -e

GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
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
        exit 1
    fi
fi

REPO_ROOT="$(pwd)"

echo -e "${BLUE}============================================================${NC}"
echo -e "${BLUE}      Shortlisted: your AI job search agent          ${NC}"
echo -e "${BLUE}                     System Updater                         ${NC}"
echo -e "${BLUE}============================================================${NC}"
echo ""

if ! command -v node &> /dev/null; then
    echo -e "${RED}[ERROR] Node.js is required to update Shortlisted.${NC}"
    exit 1
fi

if [ -f "scripts/updater.mjs" ]; then
    TMP_UPDATER="$(mktemp /tmp/shortlisted-updater-XXXXXX.mjs)"
    cp "scripts/updater.mjs" "$TMP_UPDATER"
    # The updater prints the steps and the result (and rolls back on failure).
    set +e
    node "$TMP_UPDATER" --repo-root "$REPO_ROOT" --cleanup-self "$@"
    exit $?
fi

echo -e "${RED}[ERROR] scripts/updater.mjs is missing. Re-run ./install.sh to repair your installation.${NC}"
exit 1
