#!/bin/bash
# Pulls new code from GitHub and rebuilds when main changed. Runs from cron every 5 minutes.
set -e
cd /opt/site-bot
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  git reset -q --hard origin/main
  docker compose up -d --build app caddy
  docker image prune -f >/dev/null
  echo "$(date -Is) updated to $(git rev-parse --short HEAD)"
  rm -f /var/tmp/rembg-last-try
fi
# Free background-removal service: (re)build it if it isn't running, at most once an hour.
if ! docker compose --profile photo ps --status running --services 2>/dev/null | grep -qx rembg; then
  if [ ! -f /var/tmp/rembg-last-try ] || [ -n "$(find /var/tmp/rembg-last-try -mmin +60)" ]; then
    touch /var/tmp/rembg-last-try
    docker compose --profile photo up -d --build rembg && echo "$(date -Is) rembg started" || echo "$(date -Is) rembg build failed"
  fi
fi
