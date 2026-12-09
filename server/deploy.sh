#!/usr/bin/env bash
# Rolls the Mitfliegen-Server out to vs1: copies server/ (without node_modules) to /root/grevenbroich-flug,
# builds the image there and (re)starts the container. Needs root SSH access to vs1. Whoever is flying along is
# disconnected for a moment; the page reconnects by itself.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER="${DEPLOY_SERVER:-root@152.53.168.103}"
REMOTE_DIR=/root/grevenbroich-flug

rsync -rlc --delete --exclude node_modules --exclude .DS_Store "$HERE"/ "$SERVER:$REMOTE_DIR/"
ssh "$SERVER" "cd $REMOTE_DIR && docker compose config -q && docker compose build -q && docker compose up -d && sleep 3 && docker compose ps && docker compose logs --tail 5"
# the edge routes to the container only once its health check has passed (up to 30 s)
for _ in $(seq 1 20); do
  curl -fsS https://grevenbroich-flug.manuel.kiessling.net/health 2>/dev/null && echo && exit 0
  sleep 3
done
echo "health check failed" >&2
exit 1
