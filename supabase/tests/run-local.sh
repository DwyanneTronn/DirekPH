#!/usr/bin/env bash
# Verify the schema + RLS on a throwaway local Postgres (needs `brew install postgresql`). Nothing is kept.
set -e
cd "$(dirname "$0")/../.."
D=$(mktemp -d); PORT=${PGPORT_TEST:-54329}
trap 'pg_ctl -D "$D/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
initdb -D "$D/data" -U postgres -A trust >/dev/null
pg_ctl -D "$D/data" -o "-p $PORT -k $D" -l "$D/pg.log" start >/dev/null
sleep 2
P="psql -h $D -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$P -f supabase/tests/stub_supabase.sql
$P -f supabase/migrations/0001_init.sql
$P -f supabase/migrations/0001_init.sql   # running it twice must be harmless
$P -f supabase/migrations/0002_v2.sql
$P -f supabase/migrations/0002_v2.sql   # idempotent too
$P -f supabase/tests/rls_test.sql
$P -f supabase/tests/rls_test_v2.sql
$P -f supabase/migrations/0003_timeline.sql
$P -f supabase/migrations/0003_timeline.sql
$P -f supabase/tests/rls_test_v3.sql
