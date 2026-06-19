#!/usr/bin/env bash
# install-orrery-service.sh — run Orrery as a permanent background service on this
# Mac. Installs a LaunchDaemon so it starts at boot, restarts if it crashes, and
# needs NO login (survives reboots even with no one logged in).
#
# Run ON the target Mac, with sudo:
#     sudo bash install-orrery-service.sh [repo-dir]
#
# Uninstall:
#     sudo launchctl bootout system/com.orrery.server
#     sudo rm /Library/LaunchDaemons/com.orrery.server.plist
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "run with sudo:  sudo bash $0" >&2; exit 1; }

ACCT="${SUDO_USER:-$(stat -f%Su /dev/console)}"
HOME_DIR="$(/usr/bin/dscl . -read /Users/"$ACCT" NFSHomeDirectory 2>/dev/null | awk '{print $2}')"
HOME_DIR="${HOME_DIR:-/Users/$ACCT}"
REPO="${1:-$HOME_DIR/orrery}"
[ -f "$REPO/bin/orrery.js" ] || { echo "Orrery not found at '$REPO' — pass the repo path as an argument." >&2; exit 1; }

# Find node the way the user's login shell does (handles fnm/nvm/brew installs).
NODE="$(sudo -u "$ACCT" zsh -lc 'command -v node' 2>/dev/null || true)"
[ -n "$NODE" ] || NODE="$(sudo -u "$ACCT" bash -lc 'command -v node' 2>/dev/null || true)"
[ -n "$NODE" ] || { echo "Could not find node for '$ACCT'. Check: sudo -u $ACCT zsh -lc 'which node'" >&2; exit 1; }

LABEL=com.orrery.server
PLIST="/Library/LaunchDaemons/$LABEL.plist"

# Resolve the tailnet bind host at install time and bake it into the daemon.
# LaunchDaemons can hang or fail when asking the GUI Tailscale app for its IP at
# boot, so the running service should use a concrete --host when possible.
ORRERY_HOST="${ORRERY_HOST:-}"
if [ -z "$ORRERY_HOST" ]; then
  for TS in tailscale /usr/local/bin/tailscale /opt/homebrew/bin/tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
    if command -v "$TS" >/dev/null 2>&1 || [ -x "$TS" ]; then
      ORRERY_HOST="$(sudo -u "$ACCT" "$TS" ip -4 2>/dev/null | awk '/^100\./ { print; exit }' || true)"
      [ -n "$ORRERY_HOST" ] && break
    fi
  done
fi
HOST_ARG="--tailscale"
[ -n "$ORRERY_HOST" ] && HOST_ARG="--host=$ORRERY_HOST"

# Headless Claude auth for the daemon. A background service has no login session,
# so it can't read the interactive keychain login — it needs its own token.
# Pass it in: sudo CLAUDE_CODE_OAUTH_TOKEN="$(claude setup-token)" bash install-orrery-service.sh
# If omitted, we reuse whatever token is already in the existing plist (so a plain
# re-run doesn't wipe your auth).
TOKEN="${CLAUDE_CODE_OAUTH_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -f "$PLIST" ]; then
  TOKEN="$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:CLAUDE_CODE_OAUTH_TOKEN' "$PLIST" 2>/dev/null || true)"
fi
# Strip ALL whitespace — a stray newline/space from copy-paste makes it an invalid
# HTTP header value. OAuth tokens are [A-Za-z0-9_-] only, so this is safe.
TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
TOKEN_XML=""
[ -n "$TOKEN" ] && TOKEN_XML="    <key>CLAUDE_CODE_OAUTH_TOKEN</key><string>${TOKEN}</string>"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>UserName</key><string>$ACCT</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$REPO/bin/orrery.js</string>
    <string>$HOST_ARG</string>
    <string>--no-open</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key><string>$HOME_DIR</string>
    <key>PATH</key><string>$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
$TOKEN_XML
  </dict>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$REPO/orrery.out.log</string>
  <key>StandardErrorPath</key><string>$REPO/orrery.err.log</string>
</dict>
</plist>
EOF
chown root:wheel "$PLIST"; chmod 644 "$PLIST"

launchctl bootout system "$PLIST" 2>/dev/null || true
launchctl bootstrap system "$PLIST"
launchctl enable "system/$LABEL" || true

echo "Installed '$LABEL'  (node: $NODE  repo: $REPO  user: $ACCT  bind: $HOST_ARG)."
echo "Running now, and will start at every boot — no login required."
if [ -n "$TOKEN" ]; then echo "Claude auth: headless token baked into the service ✓"; else
  echo "Claude auth: NO token set — the service can't run Claude headlessly."
  echo "  Fix: sudo CLAUDE_CODE_OAUTH_TOKEN=\"\$(claude setup-token | tail -1)\" bash $0"; fi
echo
echo "URL (waiting a few seconds for it to bind the tailnet IP)..."
sleep 4
grep -o 'http://[0-9.]*:[0-9]*/#t=[a-f0-9]*' "$REPO/orrery.out.log" 2>/dev/null | tail -1 \
  || echo "  not in the log yet — check:  tail $REPO/orrery.out.log"
echo
echo "Manage it:"
echo "  status:    sudo launchctl print system/$LABEL | head -20"
echo "  logs:      tail -f $REPO/orrery.err.log"
echo "  restart:   sudo launchctl kickstart -k system/$LABEL"
echo "  uninstall: sudo launchctl bootout system/$LABEL && sudo rm $PLIST"
