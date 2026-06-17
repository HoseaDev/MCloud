#!/usr/bin/env bash
# MCloud — build & (re)deploy the container, then wait until it's healthy.
# Run ./init.sh first (this script will call it for you if .env is missing).
set -euo pipefail
cd "$(dirname "$0")"

# Pick docker compose v2 ("docker compose") or v1 ("docker-compose").
if docker compose version >/dev/null 2>&1; then
  DC="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  DC="docker-compose"
else
  echo "ERROR: docker compose not found. Install Docker Engine first." >&2
  exit 1
fi

# Ensure .env exists and has a non-empty MC_COOKIE_SECRET.
if [ ! -f .env ] || ! grep -qE '^MC_COOKIE_SECRET=.+' .env; then
  echo "No usable .env yet — running ./init.sh"
  ./init.sh
  echo
fi

echo "Building image and starting container…"
$DC up -d --build

# Address compose publishes on (Docker bridge gateway), reachable from the host.
PORT=$(grep -E '^MC_PORT=' .env | head -1 | cut -d= -f2- || true)
PORT=${PORT:-9001}
IP=$(grep -E '^MC_GATEWAY_IP=' .env | head -1 | cut -d= -f2- || true)
IP=${IP:-172.17.0.1}

echo
echo "Waiting for MCloud to become healthy on ${IP}:${PORT}…"
for _ in $(seq 1 30); do
  if curl -fsS "http://${IP}:${PORT}/health" >/dev/null 2>&1; then
    echo
    echo "✅ MCloud is up:  http://${IP}:${PORT}  (also via your nginx domain)"
    echo "   First visit walks you through creating the admin account."
    echo "   Logs:    $DC logs -f"
    echo "   Stop:    $DC down       (data is kept in the mcloud-data volume)"
    exit 0
  fi
  sleep 1
done

echo
echo "⚠️  Not healthy after 30s. Check what happened:"
echo "   $DC ps"
echo "   $DC logs --tail=50"
exit 1
