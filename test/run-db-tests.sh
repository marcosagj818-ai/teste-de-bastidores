#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica o schema e roda os testes de segurança.
# Requer os binários do PostgreSQL instalados (PGBIN aponta para eles).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
[ -x "$PGBIN/initdb" ] || PGBIN="$(dirname "$(command -v initdb)")"
PORT="${PGPORT:-54331}"
WORK="$(mktemp -d)"
cp "$HERE/supabase-stub.sql" "$HERE/security.sql" "$HERE/../supabase/schema.sql" "$WORK/"

# o Postgres se recusa a rodar como root
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown -R postgres "$WORK"

cleanup() { as_pg "'$PGBIN/pg_ctl' -D '$WORK/data' -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

as_pg "'$PGBIN/initdb' -D '$WORK/data' -U postgres -E UTF8 --locale=C.UTF-8" >/dev/null
as_pg "'$PGBIN/pg_ctl' -D '$WORK/data' -o '-p $PORT -k $WORK' -l '$WORK/log' -w start" >/dev/null

run() { as_pg "'$PGBIN/psql' -h '$WORK' -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f '$WORK/$1'"; }
run supabase-stub.sql >/dev/null
run schema.sql >/dev/null 2>&1
run schema.sql >/dev/null 2>&1   # precisa ser seguro executar duas vezes
run security.sql 2>&1 >/dev/null | sed -n 's/^.*NOTICE:  //p;/ERROR/p;/FALHOU/p'
echo "Testes do banco: concluídos sem falhas."
