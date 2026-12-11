#!/usr/bin/env bash
# Executa migrations + testes num PostgreSQL local (requer superusuário "postgres").
set -euo pipefail
DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cat "$DIR/tests/sql/00_supabase_stubs.sql" "$DIR"/supabase/migrations/*.sql > /tmp/ff_all.sql
cat "$DIR/tests/sql/01_behavior.sql" "$DIR/tests/sql/02_radar.sql" > /tmp/ff_behavior.sql
chmod 644 /tmp/ff_all.sql /tmp/ff_behavior.sql
cd /tmp
su postgres -c "dropdb --if-exists ff_test && createdb ff_test && psql -q -v ON_ERROR_STOP=1 -d ff_test -f /tmp/ff_all.sql && psql -q -v ON_ERROR_STOP=1 -d ff_test -f /tmp/ff_behavior.sql" 2>&1 \
  | grep -v -E 'wal_level|HINT|does not exist, skipping' | sed "s/^psql:[^ ]* NOTICE:  //" | grep -E "^(ok |FALHOU|TODOS|RADAR|.*ERROR)"
