#!/usr/bin/env bash
# Sync Orrery to a remote Mac (over Tailscale/SSH) and build it there.
#
# This does NOT start anything or install a scheduler — it copies the code and
# runs install+build on the remote. You start it yourself (see the end).
#
#   HOST=my-mac.local REMOTE_DIR='~/orrery' ./scripts/deploy-to-remote.sh
#
# Requirements on the remote: Node 20+ on the login shell's PATH (your hosts pin
# node@22 via ~/.zshenv, so we run the build under `zsh -lc`).

set -euo pipefail

HOST="${HOST:-}"
REMOTE_DIR="${REMOTE_DIR:-~/orrery}"
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"

if [ -z "$HOST" ]; then
  echo "usage: HOST=<ssh-host> [REMOTE_DIR=~/orrery] ./scripts/deploy-to-remote.sh" >&2
  exit 2
fi

echo "==> syncing $LOCAL_DIR  ->  $HOST:$REMOTE_DIR"
# Create the dir, then rsync the source (never node_modules / build output / git).
ssh "$HOST" "mkdir -p $REMOTE_DIR"
rsync -az --delete \
  --exclude node_modules \
  --exclude web/dist \
  --exclude .git \
  --exclude '*.log' \
  "$LOCAL_DIR"/ "$HOST:$REMOTE_DIR"/

echo "==> installing + building on $HOST (this can take a minute)"
ssh "$HOST" "zsh -lc 'cd $REMOTE_DIR && node --version && npm install && npm run build'"

cat <<EOF

==> done. Orrery is built on $HOST.

Start it there, reachable across your tailnet:

    ssh $HOST
    cd $REMOTE_DIR
    npm start -- --tailscale --no-open

It will print a URL like http://100.x.y.z:4144/#t=<token>. Open that on your
laptop. The token is required even on the tailnet.

To keep it running after you log out, run it in tmux:
    ssh $HOST 'tmux new -d -s orrery "cd $REMOTE_DIR && npm start -- --tailscale --no-open"'
    ssh $HOST 'tmux capture-pane -t orrery -p | grep http'   # grab the URL+token

Or install the drafted LaunchAgent (you load it yourself):
    launchd/com.orrery.server.plist.template
EOF
