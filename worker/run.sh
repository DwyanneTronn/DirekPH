#!/usr/bin/env bash
# Start the Direk worker. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in worker/.env.
cd "$(dirname "$0")/.."
exec .venv/bin/python -m worker.worker
