#!/usr/bin/env bash
# MCloud — one-time initialization.
# Creates .env from .env.example and fills MC_COOKIE_SECRET with a strong random
# value. Safe to re-run: it NEVER overwrites an existing secret (so you won't
# accidentally log everyone out).
set -euo pipefail
cd "$(dirname "$0")"

ENV_FILE=".env"
EXAMPLE=".env.example"

if [ ! -f "$EXAMPLE" ]; then
  echo "ERROR: $EXAMPLE not found — run this from the MCloud project root." >&2
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  cp "$EXAMPLE" "$ENV_FILE"
  echo "Created $ENV_FILE from $EXAMPLE"
fi

# Only generate a secret if the current one is empty.
current=$(grep -E '^MC_COOKIE_SECRET=' "$ENV_FILE" | head -1 | cut -d= -f2- || true)
if [ -z "${current:-}" ]; then
  if command -v openssl >/dev/null 2>&1; then
    secret=$(openssl rand -hex 32)
  else
    # Fallback when openssl isn't installed.
    secret=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi
  # Portable in-place edit (works on both GNU and BSD sed). Hex value is
  # delimiter-safe, so use | as the sed separator.
  tmp=$(mktemp)
  sed "s|^MC_COOKIE_SECRET=.*|MC_COOKIE_SECRET=${secret}|" "$ENV_FILE" >"$tmp" && mv "$tmp" "$ENV_FILE"
  echo "Generated MC_COOKIE_SECRET (64-char random)"
else
  echo "MC_COOKIE_SECRET already set — leaving it unchanged"
fi

port=$(grep -E '^MC_PORT=' "$ENV_FILE" | head -1 | cut -d= -f2- || true)
echo
echo "Ready. Host port: ${port:-9001} (bound to 127.0.0.1 only)."
echo "Review $ENV_FILE if you want, then run:  ./deploy.sh"
