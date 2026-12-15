#!/usr/bin/env bash
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
engine=${ENGINE:-podman}
image=docker.io/postgis/postgis@sha256:530bb81ad6c5993ae870ea66095d9dc758ef5866007186833f31fb2bebdd5791
container=$("$engine" run -d --network none -e POSTGRES_HOST_AUTH_METHOD=trust \
  -v "$PWD:/repo:ro" -v "$(realpath "$(command -v bun)"):/tmp/bun:ro" "$image")
trap '"$engine" rm -fv "$container" >/dev/null' EXIT
run() { "$engine" exec -w /repo "$container" "$@"; }
for ((i=0;i<120;i++)); do
  if run pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
run createdb -U postgres -T template0 regression
psql=(psql -X -v ON_ERROR_STOP=1 -U postgres -d regression)
# Record the precondition on the target database before installing any site SQL.
initial=$(run "${psql[@]}" -Atc "select json_build_object('major',current_setting('server_version_num')::int/10000,
  'initial_user_relations',count(*),'database',current_database()) from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%'")
bun -e 'const s=JSON.parse(process.argv[1]); console.log(JSON.stringify(s)); if(s.major!==18 || s.initial_user_relations!==0) process.exit(1)' "$initial"
files=(-f packages/core/migrations/0001_platform.sql -f packages/core/migrations/0002_workflow.sql
  -f packages/core/migrations/0003_settings.sql -f packages/core/migrations/0004_dashboards.sql
  -f packages/core/migrations/0005_dashboard_widgets.sql)
site_files=$(bun -e 'console.log(require("./examples/campaigns/platform.json").sql.join("\n"))')
while read -r file; do files+=(-f "examples/campaigns/$file"); done <<< "$site_files"
run env "PGOPTIONS=-c deployment.admin=admin@example.com -c client_min_messages=warning" "${psql[@]}" -1 \
  "${files[@]}" -f deploy/sql/administrator.sql >/dev/null
run "${psql[@]}" -1 -f examples/campaigns/dev/people.sql -f examples/campaigns/test/authorization/fixtures.sql >/dev/null
run /tmp/bun examples/campaigns/test/authorization/suite.ts "$(git rev-parse HEAD)" "$image"
