#!/usr/bin/env bash
# Start Direk for a live demo: builds the web app if needed, serves on the Wi-Fi so phones can connect.
# Usage: ./scripts/run.sh            (add --rebuild to force a fresh frontend build)
set -e
cd "$(dirname "$0")/.."
if [ ! -f web/dist/index.html ] || [ "$1" = "--rebuild" ]; then
  (cd web && { [ -d node_modules ] || npm install; } && npm run build)
fi
exec .venv/bin/uvicorn app:app --host 0.0.0.0 --port "${PORT:-8000}"
