#!/usr/bin/env bash
# Pull latest main, install, build, and restart only when new commits arrived.
# Safe to run every minute. From a checkout of this repo:
#   APP_DIR defaults to the repo root (the parent of deploy/).
#   SERVICE_NAME defaults to square-civ.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="${BRANCH:-main}"
SERVICE_NAME="${SERVICE_NAME:-square-civ}"
export PATH="/usr/local/bin:/usr/bin:/bin:${PATH:-}"

cd "$APP_DIR"

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "square-civ: $APP_DIR is not a git checkout" >&2
  exit 1
fi

git fetch origin "$BRANCH"
LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse "origin/$BRANCH")"

if [[ "$LOCAL" == "$REMOTE" ]]; then
  echo "square-civ: already at ${LOCAL:0:7}"
  exit 0
fi

echo "square-civ: updating ${LOCAL:0:7} -> ${REMOTE:0:7}"
git merge --ff-only "origin/$BRANCH"
npm ci
npm run build

if command -v systemctl >/dev/null 2>&1 && systemctl cat "$SERVICE_NAME" >/dev/null 2>&1; then
  if systemctl restart "$SERVICE_NAME"; then
    echo "square-civ: restarted $SERVICE_NAME at $(git rev-parse --short HEAD)"
  else
    sudo systemctl restart "$SERVICE_NAME"
    echo "square-civ: restarted $SERVICE_NAME (via sudo) at $(git rev-parse --short HEAD)"
  fi
else
  echo "square-civ: built at $(git rev-parse --short HEAD). No $SERVICE_NAME unit found, so it was not restarted."
fi
