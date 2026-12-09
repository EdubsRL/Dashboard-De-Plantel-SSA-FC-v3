#!/bin/bash
# Testes de permissão (RLS) em um Postgres local que imita o Supabase.
# Uso: PGHOST=... PGPORT=... PGUSER=postgres ./tests/sql/run.sh
set -e
DIR=$(cd "$(dirname "$0")" && pwd); ROOT="$DIR/../.."
psql -q -c "drop database if exists squadia_test" && psql -q -c "create database squadia_test"
for f in "$DIR/00_supabase_shim.sql" "$ROOT/schema.sql" "$ROOT/migrations/004_definitive_no_login.sql" "$ROOT/migrations/005_optional_player_fields.sql" "$ROOT/migrations/006_squadia_v4.sql"; do
  psql -q -d squadia_test -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done
psql -q -d squadia_test -f "$DIR/10_rls_tests.sql"
