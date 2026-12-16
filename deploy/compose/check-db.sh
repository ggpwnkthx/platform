#!/bin/bash
# Run against a disposable Compose stack. This creates two test databases.
set -euo pipefail

compose() { docker compose -f deploy/compose/compose.yaml "$@"; }
pg() { compose exec -T postgres psql -X -U postgres -v ON_ERROR_STOP=1 "$@"; }
container() { compose exec -T postgres "$@"; }
source_db=platform_deploy_check_$$
restored_db=platform_deploy_restored_$$
owner=restore_check_owner_$$
cleanup() {
  container dropdb -U postgres --if-exists "$restored_db"
  container dropdb -U postgres --if-exists "$source_db"
  pg -d postgres -qc "DROP ROLE IF EXISTS $owner"
}
trap cleanup EXIT
container createdb -U postgres "$source_db"
container createdb -U postgres "$restored_db"

pg -d "$source_db" -q -1 < packages/core/migrations/0001_platform.sql
pg -d "$source_db" -q -1 < packages/core/migrations/0002_workflow.sql
pg -d "$source_db" -q -1 < packages/core/migrations/0003_settings.sql
pg -d "$source_db" -q -1 < packages/core/migrations/0004_dashboards.sql
pg -d "$source_db" -q -1 < packages/core/migrations/0005_dashboard_widgets.sql
pg -d "$source_db" -q -1 < packages/core/migrations/0006_jobs.sql
pg -d "$source_db" -q -1 < deploy/sql/guard.sql
pg -d "$source_db" -q -v owner="$owner" <<'SQL'
CREATE ROLE :"owner" LOGIN;
GRANT platform_users TO :"owner";
CREATE SCHEMA restore_check AUTHORIZATION :"owner";
SET SESSION AUTHORIZATION :"owner";
SELECT platform.create_table('restore_check', 'report');
ALTER TABLE restore_check.report ADD COLUMN label text;
INSERT INTO restore_check.report(label) VALUES ('original');
UPDATE restore_check.report SET label='edited';
ALTER TABLE restore_check.report RENAME TO records;
ALTER TRIGGER platform_versions ON restore_check.records RENAME TO record_history;
SELECT platform.keep_versions('restore_check.records');
DO $$
BEGIN
  BEGIN
    ALTER TABLE restore_check.records DISABLE TRIGGER record_history;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;
  RAISE EXCEPTION 'Guard allowed an owner to disable history';
END $$;
SELECT platform.create_table('restore_check', 'retired');
INSERT INTO restore_check.retired DEFAULT VALUES;
DELETE FROM restore_check.retired;
DROP TABLE restore_check.retired;
RESET SESSION AUTHORIZATION;
-- Simulate a stale reference acquiring a live relation's numeric OID.
UPDATE platform.versions SET relation = 'restore_check.records'::regclass
 WHERE ended_how = 'DELETE';
SQL
container pg_dump -U postgres -Fc "$source_db" | \
  container pg_restore -U postgres --exit-on-error -d "$restored_db"

old_oid=$(pg -d "$source_db" -Atc "SELECT 'restore_check.records'::regclass::oid")
new_oid=$(pg -d "$restored_db" -Atc "SELECT 'restore_check.records'::regclass::oid")
[[ "$old_oid" != "$new_oid" ]]
pg -d "$restored_db" -q -v owner="$owner" <<'SQL'
SET SESSION AUTHORIZATION :"owner";
DO $$
BEGIN
  IF (SELECT array_agg(data->>'label') FROM platform.row_versions
       WHERE relation = 'restore_check.records'::regclass)
     IS DISTINCT FROM ARRAY['original'] THEN
    RAISE EXCEPTION 'Restored history is missing or incorrect';
  END IF;
END $$;
SQL
echo 'Version history survives logical restore and the guard protects its trigger.'
