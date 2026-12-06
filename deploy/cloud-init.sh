#!/bin/bash
# Hetzner "Cloud config" (user data) for a fresh server. Paste as-is when creating the server.
exec > /var/log/site-bot-setup.log 2>&1
set -x
command -v docker || curl -fsSL https://get.docker.com | sh
command -v git || (apt-get update && apt-get install -y git)
git clone https://github.com/maorpe24-dot/whatsapp-site-builder.git /opt/site-bot
cd /opt/site-bot
IP=$(curl -s http://169.254.169.254/hetzner/v1/metadata/public-ipv4)
BD="$(echo $IP | tr . -).sslip.io"
printf "BASE_DOMAIN=$BD\nPUBLIC_URL=https://$BD\nDATA_DIR=/data\nREQUIRE_APPROVAL=true\nWHATSAPP_VERIFY_TOKEN=$(openssl rand -hex 12)\nSERVER_IP=$IP\n" > .env
chmod 600 .env
docker compose up -d --build
echo '*/5 * * * * root /opt/site-bot/deploy/auto-update.sh >> /var/log/site-bot-update.log 2>&1' > /etc/cron.d/site-bot-update
echo DONE
