#!/bin/bash
# Pulls new code from GitHub and rebuilds when main changed. Runs from cron every 5 minutes.
set -e
cd /opt/site-bot
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  git reset -q --hard origin/main
  docker compose up -d --build
  docker image prune -f >/dev/null
  echo "$(date -Is) updated to $(git rev-parse --short HEAD)"
fi
