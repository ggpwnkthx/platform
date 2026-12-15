-- Platform 0.9.0. Run once, as the database administrator, in a database where
-- 0004_dashboards.sql has been applied. It raises the version the marker holds and lets a
-- dashboard hold a card of words: a widget that is drawn from no relation, and so is read
-- by everyone it is shared with. A link in such a card names a relation too, and is read
-- by those who may read that.
--
--   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0005_dashboard_widgets.sql
--
-- A failure rolls back the transaction. There is no down migration.
DO $$
BEGIN
  IF (SELECT version FROM platform.installation) <> '0.8.0' THEN
    RAISE EXCEPTION 'This migration upgrades an installation of 0.8.0, and this one is at %.',
      (SELECT version FROM platform.installation);
  END IF;
END $$;
SET ROLE platform_core;
ALTER TABLE platform.installation DROP CONSTRAINT installation_version_check;
UPDATE platform.installation SET version = '0.9.0';
ALTER TABLE platform.installation ADD CONSTRAINT installation_version_check
  CHECK (version = '0.9.0');

-- May the caller read every relation a dashboard's widgets name, and every column they
-- name? A name that is no relation, or no column of the relation it is named in, is read by
-- nobody, so a rename or a drop closes the dashboard rather than opening it. A widget that
-- names no column — one that counts rows — needs a right on one column of its relation,
-- which is all PostgreSQL asks of a count.
--
-- A card of words is drawn from nothing: a widget that names no relation is read by all it
-- is shared with, and a widget that names a column without a relation of its own by nobody,
-- as before. Every relation a widget names under a key "relation", at any depth — the one
-- it is drawn from, and the one a link in a card of words leads to — is asked of the
-- caller's rights. And a second look, for a definition that was not written by the rule: no
-- other word or key in it is the name of a column of a relation it names that the caller
-- may not read.
CREATE OR REPLACE FUNCTION platform.reads_dashboard(p_definition jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH widgets AS (
    SELECT w.widget,
           platform.metadata_relation(w.widget #>> '{relation,schema}',
                                      w.widget #>> '{relation,table}') AS relation
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(p_definition -> 'widgets') = 'array'
                  THEN p_definition -> 'widgets' ELSE '[]'::jsonb END) AS w(widget)
  ),
  relations AS (
    SELECT platform.metadata_relation(r.relation #>> '{schema}',
                                      r.relation #>> '{table}') AS relation
      FROM widgets w
      CROSS JOIN LATERAL jsonb_path_query(w.widget, '$.**.relation') AS r(relation)
  )
  SELECT NOT EXISTS (
    SELECT FROM relations r
     WHERE r.relation IS NULL
        OR NOT has_any_column_privilege(r.relation, 'SELECT'))
    AND NOT EXISTS (
      SELECT FROM widgets w
       WHERE w.relation IS NULL AND jsonb_path_exists(w.widget, '$.**.column')
          OR w.relation IS NOT NULL AND EXISTS (
            SELECT FROM jsonb_path_query(w.widget, '$.**.column') AS named
             WHERE NOT coalesce((
               SELECT has_column_privilege(w.relation, a.attnum, 'SELECT')
                 FROM pg_attribute a
                WHERE a.attrelid = w.relation AND a.attname = named #>> '{}'
                  AND a.attnum > 0 AND NOT a.attisdropped), false)))
    AND NOT EXISTS (
      SELECT FROM relations r
        JOIN pg_attribute a ON a.attrelid = r.relation AND a.attnum > 0 AND NOT a.attisdropped
       WHERE NOT has_column_privilege(r.relation, a.attnum, 'SELECT')
         AND jsonb_path_exists(p_definition, '$.** ? (@ == $name || @.keyvalue().key == $name)',
                               jsonb_build_object('name', a.attname)))
$$;

RESET ROLE;
GRANT USAGE ON SCHEMA platform TO platform_admins;
