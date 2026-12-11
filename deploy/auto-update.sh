#!/bin/bash
# Pulls new code from GitHub and rebuilds when main changed. Runs from cron every 5 minutes.
set -e  # (the hardening block at the end handles its own errors)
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
# One-time server hardening (security updates installed automatically, fail2ban blocks SSH password guessing).
# Retries at most once a day until it succeeds. Never blocks the app update above.
if [ ! -f /var/lib/site-bot-hardened-v1 ] && { [ ! -f /var/tmp/harden-last-try ] || [ -n "$(find /var/tmp/harden-last-try -mmin +1440)" ]; }; then
  touch /var/tmp/harden-last-try
  if DEBIAN_FRONTEND=noninteractive apt-get update -q >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -q unattended-upgrades fail2ban >/dev/null; then
    printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
    printf '[sshd]\nenabled = true\nbackend = systemd\nmaxretry = 5\nbantime = 1h\n' > /etc/fail2ban/jail.d/site-bot.local
    systemctl enable --now unattended-upgrades fail2ban >/dev/null 2>&1; systemctl restart fail2ban || true
    touch /var/lib/site-bot-hardened-v1 && echo "$(date -Is) server hardening done"
  else
    echo "$(date -Is) server hardening failed, will retry tomorrow"
  fi
fi
