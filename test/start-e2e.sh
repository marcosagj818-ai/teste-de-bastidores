#!/usr/bin/env bash
# SOMENTE PARA TESTE: Postgres temporário + gateway em http://localhost:5190
# usuário: equipe@teste.local  senha: senha-de-teste-123
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
W="$(mktemp -d)"
cp "$HERE/supabase-stub.sql" "$HERE/../supabase/schema.sql" "$W/"
cat > "$W/seed.sql" <<'SQL'
insert into auth.users (id,email,encrypted_password) values ('11111111-1111-1111-1111-111111111111','equipe@teste.local',crypt('senha-de-teste-123',gen_salt('bf')));
insert into public.admins values ('11111111-1111-1111-1111-111111111111');
SQL
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown -R postgres "$W"
as_pg "'$PGBIN/initdb' -D '$W/data' -U postgres -E UTF8 --locale=C.UTF-8" >/dev/null 2>&1
as_pg "'$PGBIN/pg_ctl' -D '$W/data' -o '-p 54329 -k $W' -l '$W/log' -w start" >/dev/null
for f in supabase-stub schema seed; do as_pg "'$PGBIN/psql' -h '$W' -p 54329 -U postgres -q -v ON_ERROR_STOP=1 -f '$W/$f.sql'" >/dev/null 2>&1; done
cd "$HERE/.."
PGHOST="$W" nohup node test/gateway.mjs > "$W.log" 2>&1 &
sleep 1.5
echo "$W"
