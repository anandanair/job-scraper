#!/usr/bin/env bash

# Shortlisted One-Click / One-Line Installer for macOS and Linux
# Usage: curl -fsSL https://raw.githubusercontent.com/anandanair/shortlisted/main/install.sh | bash
set -e

GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${BLUE}============================================================${NC}"
echo -e "${BLUE}      Shortlisted: your AI job search agent         ${NC}"
echo -e "${BLUE}                  One-Click Installer                       ${NC}"
echo -e "${BLUE}============================================================${NC}"
echo ""

# 1. Check Node.js with friendly install guidance
echo -e "${BLUE}[*] Checking Node.js prerequisite...${NC}"
if ! command -v node &> /dev/null; then
    echo -e "${YELLOW}[!] Node.js (20+ LTS) is not installed or not in PATH.${NC}"
    if [[ "$OSTYPE" == "darwin"* ]] && command -v brew &> /dev/null; then
        read -r -p "Install Node.js LTS automatically via Homebrew? (Y/n): " INSTALL_NODE || true
        if [[ -z "$INSTALL_NODE" || "$INSTALL_NODE" =~ ^[Yy] ]]; then
            brew install node
        fi
    fi
fi

if ! command -v node &> /dev/null; then
    echo -e "${RED}[ERROR] Node.js is required to run Shortlisted.${NC}"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "  macOS quick install: brew install node   (or download from https://nodejs.org)"
    else
        echo "  Linux quick install: https://nodejs.org/en/download  (or use nvm / apt / dnf)"
    fi
    exit 1
fi
echo -e "    Found Node.js $(node -v)"
echo ""

# 2. Standardize fresh install directory to $HOME/Shortlisted (keep existing non-Downloads installs in-place)
CWD="$(pwd)"
IN_DOWNLOADS=0
if [[ "$CWD" == *"/Downloads"* ]]; then
    IN_DOWNLOADS=1
fi

DEFAULT_DIR="$HOME/Shortlisted"
# Installs from before the rename to Shortlisted live in $HOME/JobTrack: update them in place.
LEGACY_DIR="$HOME/JobTrack"
TARGET_DIR=""

if [ -f "web/package.json" ] && [ "$IN_DOWNLOADS" -eq 0 ]; then
    TARGET_DIR="$CWD"
elif [ -d "$DEFAULT_DIR/web" ] && [ -f "$DEFAULT_DIR/web/package.json" ]; then
    TARGET_DIR="$DEFAULT_DIR"
    cd "$TARGET_DIR"
    echo -e "${BLUE}[*] Existing Shortlisted installation detected at $TARGET_DIR${NC}"
elif [ -f "$LEGACY_DIR/web/package.json" ]; then
    TARGET_DIR="$LEGACY_DIR"
    cd "$TARGET_DIR"
    echo -e "${BLUE}[*] Existing installation (from when the app was called JobTrack) detected at $TARGET_DIR${NC}"
elif [ -f "web/package.json" ] && [ "$IN_DOWNLOADS" -eq 1 ]; then
    TARGET_DIR="$DEFAULT_DIR"
    echo -e "${BLUE}[*] Moving fresh install out of Downloads into $TARGET_DIR...${NC}"
    mkdir -p "$TARGET_DIR"
    tar --exclude='node_modules' --exclude='.next' -cf - . | tar -xf - -C "$TARGET_DIR"
    cd "$TARGET_DIR"
elif [ -f "shortlisted/web/package.json" ] && [ "$IN_DOWNLOADS" -eq 0 ]; then
    cd shortlisted
    TARGET_DIR="$(pwd)"
elif [ -f "job-scraper/web/package.json" ] && [ "$IN_DOWNLOADS" -eq 0 ]; then
    cd job-scraper
    TARGET_DIR="$(pwd)"
else
    TARGET_DIR="$DEFAULT_DIR"
    echo -e "${BLUE}[*] Setting up Shortlisted in $TARGET_DIR...${NC}"
    if command -v git &> /dev/null; then
        git clone https://github.com/anandanair/shortlisted.git "$TARGET_DIR"
        cd "$TARGET_DIR"
    else
        echo -e "${BLUE}[*] Git not found. Downloading repository archive...${NC}"
        mkdir -p "$TARGET_DIR"
        curl -fsSL https://github.com/anandanair/shortlisted/archive/refs/heads/main.tar.gz | tar -xz -C "$TARGET_DIR" --strip-components 1
        cd "$TARGET_DIR"
    fi
fi

chmod +x start.sh install.sh update.sh 2>/dev/null || true

# 3. Install dependencies & build production bundle
echo -e "${BLUE}[*] Step 1/3: Installing dependencies & preparing production bundle...${NC}"
RUN_SCRIPT="start"
if [ -f "scripts/launch-helper.mjs" ]; then
    RUN_SCRIPT=$(node scripts/launch-helper.mjs --ensure-build --repo-root "$TARGET_DIR" | tail -n 1 | tr -d '[:space:]')
else
    npm --prefix web install
    npm --prefix web run build || RUN_SCRIPT="dev"
fi
if [ "$RUN_SCRIPT" != "start" ] && [ "$RUN_SCRIPT" != "dev" ]; then
    if [ -f "web/.next/BUILD_ID" ]; then
        RUN_SCRIPT="start"
    else
        RUN_SCRIPT="dev"
    fi
fi

# 4. Create Desktop / App Shortcut on macOS & Linux
echo -e "${BLUE}[*] Step 2/3: Creating Desktop / App shortcut...${NC}"
if [[ "$OSTYPE" == "darwin"* ]] && [ -d "$HOME/Desktop" ]; then
    SHORTCUT="$HOME/Desktop/Shortlisted.command"
    # Replace the shortcut an install from before the rename made, so there is only one.
    rm -f "$HOME/Desktop/JobTrack.command"
    cat > "$SHORTCUT" <<EOF
#!/usr/bin/env bash
cd "$TARGET_DIR" && exec ./start.sh
EOF
    chmod +x "$SHORTCUT"
    echo -e "${GREEN}    Created '$SHORTCUT' on your Desktop!${NC}"
elif [[ "$OSTYPE" == "linux"* ]]; then
    APP_DIR="$HOME/.local/share/applications"
    mkdir -p "$APP_DIR"
    DESKTOP_ENTRY="$APP_DIR/shortlisted.desktop"
    rm -f "$APP_DIR/jobtrack.desktop"
    cat > "$DESKTOP_ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=Shortlisted
Comment=Launch Shortlisted, your AI job search agent
Exec=bash -lc 'cd "$TARGET_DIR" && ./start.sh'
Terminal=true
Categories=Office;Utility;
Icon=$TARGET_DIR/web/public/web-app-manifest-512x512.png
EOF
    chmod +x "$DESKTOP_ENTRY"
    if [ -d "$HOME/Desktop" ]; then
        cp "$DESKTOP_ENTRY" "$HOME/Desktop/Shortlisted.desktop"
        chmod +x "$HOME/Desktop/Shortlisted.desktop"
        rm -f "$HOME/Desktop/JobTrack.desktop"
    fi
    echo -e "${GREEN}    Created Shortlisted launcher shortcut!${NC}"
fi

# 5. Launch server and poll readiness before opening /setup
echo ""
echo -e "${GREEN}============================================================${NC}"
echo -e "${GREEN}  [SUCCESS] Shortlisted installation is complete!${NC}"
echo -e "${GREEN}  Installed to: $TARGET_DIR${NC}"
echo -e "${GREEN}  Tip: Double-click the Shortlisted Desktop shortcut or run ./start.sh${NC}"
echo -e "${GREEN}============================================================${NC}"
echo ""
echo -e "${BLUE}[*] Step 3/3: Starting Shortlisted ($RUN_SCRIPT) on http://localhost:3000...${NC}"

if [ -f "scripts/launch-helper.mjs" ]; then
    node scripts/launch-helper.mjs --wait-open "http://localhost:3000/setup" --port 3000 &
else
    (
        sleep 3
        if [[ "$OSTYPE" == "darwin"* ]]; then
            open "http://localhost:3000/setup" || true
        elif command -v xdg-open &> /dev/null; then
            xdg-open "http://localhost:3000/setup" || true
        fi
    ) &
fi

cd "$TARGET_DIR/web"
npm run "$RUN_SCRIPT"
